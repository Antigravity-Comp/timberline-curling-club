// Hammer-aware Championship Skip AI & Shot Solver:
// Computes exact curl-compensated delivery parameters for draws, guards, freezes, and angled
// takeouts; plans end strategy around last-stone (hammer) advantage and the 5-Rock Free Guard Zone;
// and drives dynamic AI broom sweeping while stones are in flight.

import {
  SHEET_DIMENSIONS,
  isInsideFreeGuardZone,
  isInsideHouse,
} from './sheet-regulation-constants.js';
import { predictDeliveryPath } from './stone-curl-physics.js';
import { measureClosestStones } from './granite-collision-solver.js';

export function solveDrawDeliveryForTarget(targetXFt, targetYFt, curlTurnSign = 1) {
  const clampedX = Math.max(SHEET_DIMENSIONS.farHogLineXFt + 2.5, Math.min(SHEET_DIMENSIONS.backLineXFt - 0.3, targetXFt));
  const clampedY = Math.max(-SHEET_DIMENSIONS.halfWidthFt + 0.8, Math.min(SHEET_DIMENSIONS.halfWidthFt - 0.8, targetYFt));

  // Binary search weightFraction so finalX matches clampedX
  let lowW = 0.08;
  let highW = 0.78;
  let bestAim = 0;
  let bestWeight = 0.60;

  for (let iter = 0; iter < 11; iter += 1) {
    const midW = 0.5 * (lowW + highW);
    const zeroProbe = predictDeliveryPath({
      aimAngleRad: 0,
      weightFraction: midW,
      curlTurnSign,
      sweepingActive: false,
      sampleIntervalSteps: 8,
    });
    const dx = Math.max(8, zeroProbe.finalX - SHEET_DIMENSIONS.launchHackXFt);
    const naturalCurlY = zeroProbe.finalY;
    const estAim = Math.atan2(clampedY - naturalCurlY, dx);

    const aimedProbe = predictDeliveryPath({
      aimAngleRad: estAim,
      weightFraction: midW,
      curlTurnSign,
      sweepingActive: false,
      sampleIntervalSteps: 8,
    });

    bestWeight = midW;
    bestAim = estAim + Math.atan2(clampedY - aimedProbe.finalY, dx) * 0.85;

    if (aimedProbe.finalX < clampedX) {
      lowW = midW;
    } else {
      highW = midW;
    }
  }

  const finalCheck = predictDeliveryPath({
    aimAngleRad: bestAim,
    weightFraction: bestWeight,
    curlTurnSign,
    sweepingActive: false,
    sampleIntervalSteps: 4,
  });

  return {
    aimAngleRad: Math.max(-0.26, Math.min(0.26, bestAim)),
    weightFraction: Math.max(0.12, Math.min(0.98, bestWeight)),
    curlTurnSign,
    predictedX: finalCheck.finalX,
    predictedY: finalCheck.finalY,
    targetX: clampedX,
    targetY: clampedY,
  };
}

export function solveTakeoutDeliveryForTarget(
  targetStone,
  { rollOffsetRatio = 0, curlTurnSign = 1, weightFraction = 0.86 } = {}
) {
  const diameter = SHEET_DIMENSIONS.stoneRadiusFt * 2;
  // Impact point just ahead of target stone center along -x, offset laterally for angled takeout/roll
  const clampedOffset = Math.max(-0.78, Math.min(0.78, rollOffsetRatio));
  const lateralOffset = clampedOffset * diameter;
  const contactX = targetStone.x - Math.sqrt(Math.max(0.08, diameter * diameter - lateralOffset * lateralOffset));
  const contactY = targetStone.y + lateralOffset;

  let aimAngleRad = Math.atan2(contactY, contactX - SHEET_DIMENSIONS.launchHackXFt);

  for (let iter = 0; iter < 6; iter += 1) {
    const path = predictDeliveryPath({
      aimAngleRad,
      weightFraction,
      curlTurnSign,
      sweepingActive: false,
      sampleIntervalSteps: 2,
    });
    // Find y of trajectory when crossing contactX
    let yAtContact = path.finalY;
    for (let i = 1; i < path.points.length; i += 1) {
      const p0 = path.points[i - 1];
      const p1 = path.points[i];
      if (p1.x >= contactX) {
        const span = Math.max(1e-5, p1.x - p0.x);
        const alpha = (contactX - p0.x) / span;
        yAtContact = p0.y + (p1.y - p0.y) * alpha;
        break;
      }
    }
    const errY = contactY - yAtContact;
    aimAngleRad += errY / Math.max(10, contactX - SHEET_DIMENSIONS.launchHackXFt);
  }

  return {
    aimAngleRad: Math.max(-0.26, Math.min(0.26, aimAngleRad)),
    weightFraction,
    curlTurnSign,
    targetX: targetStone.x,
    targetY: targetStone.y,
  };
}

function isLineBlockedByGuard(stones, aimAngleRad, weightFraction, curlTurnSign, stopCheckBeforeX) {
  const path = predictDeliveryPath({
    aimAngleRad,
    weightFraction,
    curlTurnSign,
    sweepingActive: false,
    sampleIntervalSteps: 2,
  });
  const clearance = SHEET_DIMENSIONS.stoneRadiusFt * 2.02;
  for (const pt of path.points) {
    if (pt.x >= stopCheckBeforeX) break;
    for (const stone of stones) {
      if (!stone.inPlay || stone.x >= stopCheckBeforeX) continue;
      if (Math.hypot(pt.x - stone.x, pt.y - stone.y) < clearance) {
        return stone;
      }
    }
  }
  return null;
}

export function evaluateEndStrategyPlan({ hasHammer, endNumber, totalEnds, scoreDiff, stonesDelivered }) {
  const lateGame = endNumber >= totalEnds - 1;
  if (hasHammer) {
    if (lateGame && scoreDiff < 0) {
      return {
        headline: 'HAMMER OFFENSE · CORNER GUARDS FOR 2+',
        detail: 'Keep center open; use corner guards to convert 2+ with Hammer.',
      };
    }
    if (stonesDelivered >= 14) {
      return {
        headline: 'HAMMER CONVERSION · LAST-STONE EDGE',
        detail: 'Clear opposition counter or draw the 4-ft button to score.',
      };
    }
    return {
      headline: 'WITH HAMMER · SPLIT RINGS & SCORE TWO',
      detail: 'Peel center guards after Rock 5 and save Hammer for the pin.',
    };
  }

  if (lateGame && scoreDiff > 0) {
    return {
      headline: 'NO HAMMER · GUARD CENTER & FORCE SINGLE',
      detail: 'Guard center line tightly to force 1 point and regain Hammer.',
    };
  }
  return {
    headline: 'NO HAMMER · TIGHT CENTER GUARD & STEAL',
    detail: 'Place Free Guard Zone cover early, then draw onto the button.',
  };
}

export function chooseOpenCurlDraw(stones, targetX, targetY) {
  const cw = solveDrawDeliveryForTarget(targetX, targetY, 1);
  const ccw = solveDrawDeliveryForTarget(targetX, targetY, -1);
  const cwBlocked = isLineBlockedByGuard(stones, cw.aimAngleRad, cw.weightFraction, 1, targetX - 1.2);
  const ccwBlocked = isLineBlockedByGuard(stones, ccw.aimAngleRad, ccw.weightFraction, -1, targetX - 1.2);

  if (!cwBlocked && ccwBlocked) return cw;
  if (!ccwBlocked && cwBlocked) return ccw;
  return targetY >= 0 ? ccw : cw;
}

export function recommendPlayerSkipCall({
  stones,
  playerTeam,
  hammerTeam,
  stonesDelivered,
}) {
  const opponentTeam = playerTeam === 'ruby' ? 'amber' : 'ruby';
  const hasHammer = hammerTeam === playerTeam;
  const fgzProtected = stonesDelivered < SHEET_DIMENSIONS.freeGuardRocksCount;
  const rankedHouse = measureClosestStones(stones);
  const oppBest = rankedHouse.find((r) => r.team === opponentTeam);
  const myGuards = stones.filter(
    (s) => s.inPlay && s.team === playerTeam && s.x < -5.5 && s.x > -19.5
  );

  // Last stone of end with hammer: clinch!
  if (stonesDelivered === 15 && hasHammer) {
    if (oppBest && oppBest.centerDistanceFt < 1.35) {
      const hit = solveTakeoutDeliveryForTarget(oppBest.stone, {
        rollOffsetRatio: oppBest.y >= 0 ? -0.18 : 0.18,
        curlTurnSign: oppBest.y >= 0 ? -1 : 1,
        weightFraction: 0.86,
      });
      return {
        ...hit,
        callTitle: 'HAMMER TAKEOUT & STICK',
        callDetail: 'Remove opponent shot stone and hold inside the 4-foot ring',
      };
    }
    const draw = chooseOpenCurlDraw(stones, 0.0, 0.0);
    return {
      ...draw,
      callTitle: 'HAMMER DRAW TO BUTTON',
      callDetail: 'Last-stone draw to the pinhole to clinch the end',
    };
  }

  // Early without hammer: place center guard if none exists
  const centerGuards = stones.filter(
    (s) => s.inPlay && s.x > -16.5 && s.x < -6.8 && Math.abs(s.y) < 1.8
  );
  if (!hasHammer && stonesDelivered < 4 && centerGuards.length === 0) {
    const guardShot = chooseOpenCurlDraw(stones, -10.8, 0.0);
    return {
      ...guardShot,
      callTitle: 'TIGHT CENTER GUARD',
      callDetail: 'Protected by 5-Rock Free Guard Zone — sets up steal behind cover',
    };
  }

  // Opponent holds shot rock inside 8-foot and line is open (and not FGZ protected)
  if (oppBest && oppBest.centerDistanceFt < 4.2) {
    const illegalFgz = fgzProtected && isInsideFreeGuardZone(oppBest.stone);
    if (!illegalFgz) {
      const turn = oppBest.y >= 0 ? -1 : 1;
      const rollRatio = oppBest.y > 0.4 ? -0.24 : oppBest.y < -0.4 ? 0.24 : 0;
      const hit = solveTakeoutDeliveryForTarget(oppBest.stone, {
        rollOffsetRatio: rollRatio,
        curlTurnSign: turn,
        weightFraction: 0.86,
      });
      const blocker = isLineBlockedByGuard(stones, hit.aimAngleRad, hit.weightFraction, turn, oppBest.x - 1.1);
      if (!blocker) {
        return {
          ...hit,
          callTitle: Math.abs(rollRatio) > 0.1 ? 'HIT & ROLL TOWARD PIN' : 'CONTROL NOSE TAKEOUT',
          callDetail: 'Clear opposition counter and roll shooter toward the button',
        };
      }
    }
  }

  // Draw behind existing guard if available
  if (myGuards.length > 0) {
    const g = myGuards[0];
    const tuckY = Math.max(-1.6, Math.min(1.6, g.y * 0.7));
    // Choose turn that curls IN behind the guard!
    const preferredTurn = g.y >= 0 ? -1 : 1;
    const draw = solveDrawDeliveryForTarget(-0.35, tuckY, preferredTurn);
    return {
      ...draw,
      callTitle: 'COME-AROUND DRAW',
      callDetail: 'Curl around guard cover onto the 4-foot ring',
    };
  }

  // With hammer early: corner guard or split 4-foot draw
  if (hasHammer && stonesDelivered < 4) {
    const cornerDraw = solveDrawDeliveryForTarget(-9.8, 2.85, -1);
    return {
      ...cornerDraw,
      callTitle: 'CORNER FREE GUARD',
      callDetail: 'Build outside cover while keeping center takeout lane open',
    };
  }

  const buttonDraw = chooseOpenCurlDraw(stones, 0.15, stonesDelivered % 2 === 0 ? -0.55 : 0.55);
  return {
    ...buttonDraw,
    callTitle: 'DRAW TOP FOUR-FOOT',
    callDetail: 'Settle biting the button with backing weight',
  };
}

export function selectSkipTacticalShot(matchState, aiTeam, rng = Math.random) {
  const baseCall = recommendPlayerSkipCall({
    stones: matchState.stones,
    playerTeam: aiTeam,
    hammerTeam: matchState.hammerTeam,
    stonesDelivered: matchState.stonesDelivered,
  });

  // Subtle championship-grade execution variance so AI plays believably yet skillfully
  const aimJitter = (rng() - 0.5) * 0.0055;
  const weightJitter = (rng() - 0.5) * 0.014;

  return {
    ...baseCall,
    aimAngleRad: baseCall.aimAngleRad + aimJitter,
    weightFraction: Math.max(0.15, Math.min(0.99, baseCall.weightFraction + weightJitter)),
  };
}

export function shouldAiSweepSlidingStone(stone, plannedShot) {
  if (!stone || !stone.inPlay || !plannedShot) return false;
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 0.6 || stone.x > SHEET_DIMENSIONS.backLineXFt - 0.5) return false;

  // For takeout weights, sweep when slightly off curl line to keep trajectory straight
  if (plannedShot.weightFraction >= 0.78) {
    const remainingDx = plannedShot.targetX - stone.x;
    if (remainingDx <= 1.0) return false;
    const projectedY = stone.y + (stone.vy / Math.max(1, stone.vx)) * remainingDx;
    return Math.abs(projectedY - plannedShot.targetY) > 0.35;
  }

  // For draws/guards, estimate remaining stopping distance and sweep if running >0.6 ft light
  const approxRemainingCarry = (speed * speed) / (2 * 4.05);
  const projectedStopX = stone.x + approxRemainingCarry;
  return projectedStopX < plannedShot.targetX - 0.55;
}
