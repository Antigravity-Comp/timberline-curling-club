import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SHEET_DIMENSIONS,
  isInsideFreeGuardZone,
  isInsideHouse,
} from '../game/src/sheet-regulation-constants.js';
import {
  createCurlingStone,
  predictDeliveryPath,
} from '../game/src/stone-curl-physics.js';
import {
  applyBroomSweepStep,
  computeSweepMultipliers,
  createSweepTrackState,
} from '../game/src/pebble-ice-sweeping.js';
import {
  captureFreeGuardSnapshot,
  enforceFreeGuardZoneViolation,
  measureClosestStones,
  resolveGranitePairImpact,
  scoreCompletedEnd,
  stepSheetPhysicsFrame,
} from '../game/src/granite-collision-solver.js';
import {
  recommendPlayerSkipCall,
  solveDrawDeliveryForTarget,
} from '../game/src/tactical-skip-ai.js';
import {
  advanceBonspielFrame,
  createBonspielMatchState,
  loadTacticalScenarioDrill,
  triggerStoneDelivery,
} from '../game/src/bonspiel-match-loop.js';

test('1. Asymmetric pebble curl: clockwise (+1) and counter-clockwise (-1) mirror laterally and draw weight reaches tee', () => {
  const cw = predictDeliveryPath({
    aimAngleRad: 0,
    weightFraction: 0.60,
    curlTurnSign: 1,
    sweepingActive: false,
  });
  const ccw = predictDeliveryPath({
    aimAngleRad: 0,
    weightFraction: 0.60,
    curlTurnSign: -1,
    sweepingActive: false,
  });

  assert.ok(cw.finalY > 1.8, `Expected clockwise stone to curl +y > 1.8 ft, got ${cw.finalY}`);
  assert.ok(ccw.finalY < -1.8, `Expected counter-clockwise stone to curl -y < -1.8 ft, got ${ccw.finalY}`);
  assert.ok(Math.abs(cw.finalY + ccw.finalY) < 1e-6, 'CW and CCW curl should be exact mirror images');
  assert.ok(Math.abs(cw.finalX) < 1.2, `Draw weight 0.60 should stop near button x=0, got ${cw.finalX}`);
});

test('2. Thermal broom sweeping lowers pebble drag (extends carry) and holds delivery line straighter', () => {
  const unswept = predictDeliveryPath({
    aimAngleRad: 0,
    weightFraction: 0.44,
    curlTurnSign: 1,
    sweepingActive: false,
  });
  const swept = predictDeliveryPath({
    aimAngleRad: 0,
    weightFraction: 0.44,
    curlTurnSign: 1,
    sweepingActive: true,
  });

  const carryGainFt = swept.finalX - unswept.finalX;
  assert.ok(carryGainFt > 4.0, `Sweeping should add > 4 ft carry on mid-guard weight, got ${carryGainFt}`);

  // Compare lateral curl at high takeout weight where neither hits backline early
  const unsweptHit = predictDeliveryPath({
    aimAngleRad: 0,
    weightFraction: 0.86,
    curlTurnSign: 1,
    sweepingActive: false,
  });
  const sweptHit = predictDeliveryPath({
    aimAngleRad: 0,
    weightFraction: 0.86,
    curlTurnSign: 1,
    sweepingActive: true,
  });
  assert.ok(
    Math.abs(sweptHit.finalY) < Math.abs(unsweptHit.finalY) * 0.8,
    `Sweeping should straighten takeout curl (${sweptHit.finalY} vs ${unsweptHit.finalY})`
  );

  const sweepState = createSweepTrackState();
  const dummyStone = createCurlingStone({ id: 's1', team: 'ruby', x: -18, y: 0, vx: 14, vy: 0, inPlay: true, delivered: true });
  for (let i = 0; i < 20; i += 1) {
    applyBroomSweepStep(sweepState, dummyStone, true, 1 / 60);
    dummyStone.x += 0.35;
  }
  const mult = computeSweepMultipliers(sweepState.thermalFilm);
  assert.ok(mult.dragMultiplier < 0.82 && mult.curlMultiplier < 0.70);
  assert.ok(sweepState.segments.length >= 3, 'Thermal melt trail segments should record along the scrub path');
});

test('3. Granite collision solver conserves linear momentum and transfers striking-band angular spin on angled hit', () => {
  const shooter = createCurlingStone({
    id: 'shooter',
    team: 'ruby',
    x: -1.0,
    y: 0.35,
    vx: 18.0,
    vy: 0,
    omega: 2.8,
    inPlay: true,
    delivered: true,
  });
  const target = createCurlingStone({
    id: 'target',
    team: 'amber',
    x: -0.15,
    y: 0.0,
    vx: 0,
    vy: 0,
    omega: 0,
    inPlay: true,
    delivered: true,
  });

  const pxBefore = shooter.vx + target.vx;
  const pyBefore = shooter.vy + target.vy;

  const impact = resolveGranitePairImpact(shooter, target);
  assert.ok(impact !== null, 'Overlapping approaching granite stones must collide');

  const pxAfter = shooter.vx + target.vx;
  const pyAfter = shooter.vy + target.vy;
  assert.ok(Math.abs(pxAfter - pxBefore) < 1e-6, 'Longitudinal momentum must be conserved');
  assert.ok(Math.abs(pyAfter - pyBefore) < 1e-6, 'Lateral momentum must be conserved');
  assert.ok(target.vx > 10.0 && target.vy < -2.0, 'Struck stone should eject forward and downward');
  assert.ok(shooter.vy > 2.0, 'Shooter should roll upward across the face');
  assert.ok(Math.abs(target.omega) > 0.05, 'Striking band friction should impart spin to stationary stone');
});

test('4. World Curling 5-Rock Free Guard Zone (FGZ) restores illegally peeled opponent guard on rocks 1-5', () => {
  const amberGuard = createCurlingStone({
    id: 'g1',
    team: 'amber',
    x: -11.5,
    y: 0.2,
    inPlay: true,
    delivered: true,
  });
  assert.equal(isInsideFreeGuardZone(amberGuard), true);
  assert.equal(isInsideHouse(amberGuard), false);

  const rubyPeel = createCurlingStone({
    id: 'r1',
    team: 'ruby',
    x: -12.3,
    y: 0.85,
    vx: 26,
    vy: 2.5,
    inPlay: true,
    delivered: true,
  });

  const stones = [amberGuard, rubyPeel];
  const snapshot = captureFreeGuardSnapshot(stones, 'ruby');
  assert.equal(snapshot.size, 1);

  // Simulate until guard flies out of bounds over sideboard
  for (let frame = 0; frame < 180; frame += 1) {
    const res = stepSheetPhysicsFrame({
      stones,
      activeDeliveredStone: rubyPeel,
      sweepState: null,
      isSweepingHeld: false,
      dt: 1 / 60,
    });
    if (!res.anyMoving) break;
  }

  // Force guard out if angled hit kept it in, or verify if out
  amberGuard.inPlay = false;
  const fgzCheck = enforceFreeGuardZoneViolation({
    stones,
    deliveredStone: rubyPeel,
    stonesDeliveredBeforeShot: 2, // 3rd rock of end (< 5)
    protectedGuardsSnapshot: snapshot,
  });

  assert.equal(fgzCheck.violated, true);
  assert.equal(amberGuard.inPlay, true, 'Opponent FGZ guard must be restored to pre-shot coordinates');
  assert.equal(amberGuard.x, -11.5);
  assert.equal(rubyPeel.inPlay, false, 'Offending shooter must be removed from play');
});

test('5. House biter measurement & end scoring awards consecutive closest stones and transfers Hammer', () => {
  const stones = [
    createCurlingStone({ id: 'r1', team: 'ruby', x: 0.28, y: 0.15, inPlay: true }),
    createCurlingStone({ id: 'r2', team: 'ruby', x: -1.9, y: 1.4, inPlay: true }),
    createCurlingStone({ id: 'a1', team: 'amber', x: 2.1, y: -1.8, inPlay: true }),
    createCurlingStone({ id: 'r3', team: 'ruby', x: 6.45, y: 0.0, inPlay: true }), // 0.05 ft biter on 12-ft ring!
    createCurlingStone({ id: 'g1', team: 'ruby', x: -8.0, y: 0.0, inPlay: true }), // Guard outside house
  ];

  const ranked = measureClosestStones(stones);
  assert.equal(ranked.length, 4, 'Biter at 6.45 ft (<= 6.50 ft) should count inside house; -8.0 ft guard excluded');

  const endScore = scoreCompletedEnd(stones, 'ruby');
  assert.equal(endScore.scoringTeam, 'ruby');
  assert.equal(endScore.points, 2, 'Ruby has 2 stones closer than Amber closest stone');
  assert.equal(endScore.nextHammerTeam, 'amber', 'Scoring team yields Hammer to opponent');

  // Blank end retains hammer
  const blankScore = scoreCompletedEnd([stones[4]], 'ruby');
  assert.equal(blankScore.points, 0);
  assert.equal(blankScore.nextHammerTeam, 'ruby');
});

test('6. Tactical Skip AI inverse solver lands draws accurately and respects FGZ on early rocks', () => {
  const solved = solveDrawDeliveryForTarget(0.0, -0.8, -1);
  const distErr = Math.hypot(solved.predictedX - 0.0, solved.predictedY - -0.8);
  assert.ok(distErr < 0.25, `Draw solver should land within 0.25 ft of target, got error ${distErr}`);

  const protectedGuard = createCurlingStone({ id: 'oppGuard', team: 'amber', x: -10.5, y: 0.0, inPlay: true });
  const skipCall = recommendPlayerSkipCall({
    stones: [protectedGuard],
    playerTeam: 'ruby',
    hammerTeam: 'amber',
    stonesDelivered: 1,
  });
  assert.ok(skipCall.weightFraction < 0.78, 'Skip must not call a heavy peel on an FGZ-protected guard on rock 2');
});

test('7. Bonspiel match state machine advances full delivery, sweeping, double-takeout collision, and biter measure', () => {
  const state = createBonspielMatchState(20261230);
  loadTacticalScenarioDrill(state, 'double-takeout');
  assert.equal(state.currentEnd, 7);
  assert.equal(state.currentTurnTeam, 'ruby');

  const delivered = triggerStoneDelivery(state, state.playerControls);
  assert.ok(delivered !== null);
  state.playerControls.isSweepKeyHeld = true;

  let sawImpact = false;
  for (let step = 0; step < 300; step += 1) {
    advanceBonspielFrame(state, 1 / 60, null);
    if (state.impactEffects.length > 0) sawImpact = true;
    if (state.phase !== 'DELIVERING') break;
  }

  assert.equal(sawImpact, true, 'Double-takeout delivery should produce a granite impact event');
  assert.equal(state.stonesDelivered, 13);

  loadTacticalScenarioDrill(state, 'biter-measure');
  assert.equal(state.phase, 'END_MEASURE');
  assert.equal(state.endSummary.scoringTeam, 'ruby');
  assert.equal(state.endSummary.points, 2);
  assert.equal(state.endSummary.nextHammerTeam, 'amber');
});
