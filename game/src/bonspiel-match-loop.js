// Timberline Curling Club — Championship 8-End Bonspiel State Machine & Input Loop:
// Coordinates aiming, delivery, live thermal sweeping, AI Skip turns, Free Guard Zone
// enforcement, impact frost effects, House Zoom camera transitions, and Tactical Drills.

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  HUD_BOTTOM_TOP,
  SCOREBOARD_TOP_HEIGHT,
  SHEET_DIMENSIONS,
  canvasToSheetFeet,
  computeCameraProjection,
} from './sheet-regulation-constants.js';
import {
  createCurlingStone,
  launchDeliveredStone,
  predictDeliveryPath,
} from './stone-curl-physics.js';
import {
  createSweepTrackState,
  decayThermalMeltTrail,
} from './pebble-ice-sweeping.js';
import {
  captureFreeGuardSnapshot,
  enforceFreeGuardZoneViolation,
  scoreCompletedEnd,
  stepSheetPhysicsFrame,
} from './granite-collision-solver.js';
import {
  recommendPlayerSkipCall,
  selectSkipTacticalShot,
  shouldAiSweepSlidingStone,
  solveDrawDeliveryForTarget,
  solveTakeoutDeliveryForTarget,
} from './tactical-skip-ai.js';
import {
  createRinkSurfaceCache,
  renderCurlingHallScene,
} from './rink-arena-renderer.js';
import {
  hitTestHudControls,
  renderBonspielFinalOverlay,
  renderClubHangScoreboard,
  renderEndMeasureOverlay,
  renderShotAndSweepHud,
} from './club-scoreboard-hud.js';
import {
  createCurlingAudioEngine,
  playEndScoredBellChime,
  playGraniteCollisionClack,
  updateSlidingRoarAndSweepAudio,
} from './granite-webaudio-sfx.js';

export function createDeterministicRng(seed = 20261230) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function throwingTeamForStoneIndex(stonesDelivered, hammerTeam) {
  // Lead stone (index 0) is thrown by the team WITHOUT hammer; last stone (index 15) is HAMMER!
  const nonHammer = hammerTeam === 'ruby' ? 'amber' : 'ruby';
  return stonesDelivered % 2 === 0 ? nonHammer : hammerTeam;
}

export function createBonspielMatchState(seed = 20261230) {
  const rng = createDeterministicRng(seed);
  const state = {
    rng,
    totalEnds: 8,
    currentEnd: 1,
    hammerTeam: 'ruby',
    currentTurnTeam: 'amber',
    stonesDelivered: 0,
    scores: { ruby: 0, amber: 0 },
    endHistory: Array(8).fill(null),
    phase: 'AIMING', // 'AIMING' | 'DELIVERING' | 'END_MEASURE' | 'MATCH_OVER'
    stones: [],
    activeDeliveredStone: null,
    protectedGuardsSnapshot: null,
    sweepState: createSweepTrackState(),
    unsweptBaselineOnLaunch: null,
    lastDeliveredShotMeta: null,
    aiPlannedShot: null,
    aiThinkTimerSec: 0.55,
    playerControls: {
      aimAngleRad: -0.058,
      weightFraction: 0.60,
      curlTurnSign: 1,
      isSweepKeyHeld: false,
      isSweepMouseHeld: false,
    },
    aimPreviewPath: null,
    sweptPreviewPath: null,
    skipRecommendation: null,
    cameraTargetZoom: 0,
    cameraZoomProgress: 0,
    camera: computeCameraProjection(0),
    impactEffects: [],
    endSummary: null,
    caliperAngleRad: -0.8,
    bannerMessage: 'MOVE MOUSE OR ↑/↓ TO AIM · ←/→ WEIGHT · SPACE TO DELIVER & SWEEP',
    bannerTimerSec: 6.5,
  };

  setupFreshEnd(state, 1, 'ruby');
  return state;
}

export function setupFreshEnd(state, endNumber, hammerTeam) {
  state.currentEnd = endNumber;
  state.hammerTeam = hammerTeam;
  state.stonesDelivered = 0;
  state.stones = [];
  state.activeDeliveredStone = null;
  state.protectedGuardsSnapshot = null;
  state.sweepState = createSweepTrackState();
  state.unsweptBaselineOnLaunch = null;
  state.impactEffects = [];
  state.endSummary = null;
  state.cameraTargetZoom = 0;
  state.phase = 'AIMING';
  prepareNextThrowTurn(state);
}

function refreshAimPreviews(state) {
  if (state.currentTurnTeam === 'ruby') {
    state.skipRecommendation = recommendPlayerSkipCall({
      stones: state.stones,
      playerTeam: 'ruby',
      hammerTeam: state.hammerTeam,
      stonesDelivered: state.stonesDelivered,
    });
  } else {
    state.skipRecommendation = null;
  }

  state.aimPreviewPath = predictDeliveryPath({
    aimAngleRad: state.playerControls.aimAngleRad,
    weightFraction: state.playerControls.weightFraction,
    curlTurnSign: state.playerControls.curlTurnSign,
    sweepingActive: false,
    sampleIntervalSteps: 4,
  });
  state.sweptPreviewPath = predictDeliveryPath({
    aimAngleRad: state.playerControls.aimAngleRad,
    weightFraction: state.playerControls.weightFraction,
    curlTurnSign: state.playerControls.curlTurnSign,
    sweepingActive: true,
    sampleIntervalSteps: 5,
  });
}

function prepareNextThrowTurn(state) {
  if (state.stonesDelivered >= 16) {
    concludeCurrentEnd(state);
    return;
  }

  state.currentTurnTeam = throwingTeamForStoneIndex(state.stonesDelivered, state.hammerTeam);
  state.phase = 'AIMING';
  state.activeDeliveredStone = null;
  state.sweepState = createSweepTrackState();
  state.unsweptBaselineOnLaunch = null;

  if (state.currentTurnTeam === 'amber') {
    state.aiThinkTimerSec = 0.55;
    state.aiPlannedShot = selectSkipTacticalShot(state, 'amber', state.rng);
    state.bannerMessage = `NORTHWOOD AMBER SKIP CALL: ${state.aiPlannedShot.callTitle}`;
    state.bannerTimerSec = 3.2;
  } else {
    refreshAimPreviews(state);
    if (state.skipRecommendation) {
      state.bannerMessage = `SKIP RECOMMENDS [T]: ${state.skipRecommendation.callTitle} — ${state.skipRecommendation.callDetail}`;
      state.bannerTimerSec = 4.5;
    }
  }
}

export function triggerStoneDelivery(state, shotParams) {
  if (state.phase !== 'AIMING') return null;

  const team = state.currentTurnTeam;
  const stoneNum = Math.floor(state.stonesDelivered / 2) + 1;
  const stone = createCurlingStone({
    id: `end${state.currentEnd}_s${state.stonesDelivered + 1}_${team}`,
    team,
    stoneNumber: stoneNum,
  });

  launchDeliveredStone(stone, shotParams);
  state.protectedGuardsSnapshot = captureFreeGuardSnapshot(state.stones, team);
  state.stones.push(stone);
  state.activeDeliveredStone = stone;
  state.sweepState = createSweepTrackState();
  state.lastDeliveredShotMeta = { ...shotParams, team };

  state.unsweptBaselineOnLaunch = predictDeliveryPath({
    aimAngleRad: shotParams.aimAngleRad,
    weightFraction: shotParams.weightFraction,
    curlTurnSign: shotParams.curlTurnSign,
    sweepingActive: false,
    sampleIntervalSteps: 4,
  });

  state.phase = 'DELIVERING';
  return stone;
}

function spawnImpactFrostEffect(state, impact) {
  const shards = [];
  for (let i = 0; i < 16; i += 1) {
    const spread = (i / 16) * Math.PI * 2 + state.rng() * 0.3;
    const spd = 1.6 + state.rng() * 4.8;
    shards.push({
      vx: Math.cos(spread) * spd,
      vy: Math.sin(spread) * spd,
      size: 2.2 + state.rng() * 2.4,
    });
  }

  state.impactEffects.push({
    ...impact,
    ageSec: 0,
    durationSec: 1.15,
    shards,
  });
}

function concludeCurrentEnd(state, playAudioFn) {
  const result = scoreCompletedEnd(state.stones, state.hammerTeam);
  const rubyPts = result.scoringTeam === 'ruby' ? result.points : 0;
  const amberPts = result.scoringTeam === 'amber' ? result.points : 0;

  state.scores.ruby += rubyPts;
  state.scores.amber += amberPts;
  state.endHistory[state.currentEnd - 1] = { ruby: rubyPts, amber: amberPts };
  state.hammerTeam = result.nextHammerTeam;

  state.endSummary = {
    ...result,
    endNumber: state.currentEnd,
  };
  state.caliperAngleRad = -0.85;
  state.cameraTargetZoom = 1;
  state.phase = state.currentEnd >= state.totalEnds ? 'MATCH_OVER' : 'END_MEASURE';

  if (playAudioFn) {
    playAudioFn(result.points);
  }
}

export function loadTacticalScenarioDrill(state, drillName) {
  state.impactEffects = [];
  state.sweepState = createSweepTrackState();
  state.unsweptBaselineOnLaunch = null;
  state.endSummary = null;

  if (drillName === 'sweep-draw' || drillName === '1') {
    // Championship End 6 of 8: Ruby 5 - 4 Amber, Ruby holds Hammer, 7 stones in play!
    state.currentEnd = 6;
    state.hammerTeam = 'ruby';
    state.scores = { ruby: 5, amber: 4 };
    state.endHistory = [
      { ruby: 2, amber: 0 },
      { ruby: 0, amber: 2 },
      { ruby: 1, amber: 0 },
      { ruby: 0, amber: 2 },
      { ruby: 2, amber: 0 },
      null,
      null,
      null,
    ];
    state.stonesDelivered = 11; // Stone 12 of 16 (Ruby throw!)
    state.currentTurnTeam = 'ruby';
    state.cameraTargetZoom = 0;
    state.cameraZoomProgress = 0;
    state.camera = computeCameraProjection(0);

    state.stones = [
      createCurlingStone({ id: 'd1_g1', team: 'amber', x: -11.4, y: -0.25, angle: 0.5, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd1_g2', team: 'ruby', x: -9.2, y: 2.85, angle: -0.8, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd1_a1', team: 'amber', x: -1.65, y: 1.55, angle: 1.1, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd1_r1', team: 'ruby', x: 1.15, y: -1.75, angle: -0.4, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd1_a2', team: 'amber', x: 0.72, y: 0.62, angle: 0.3, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd1_r2', team: 'ruby', x: 3.35, y: 2.15, angle: 1.4, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd1_a3', team: 'amber', x: -3.85, y: -2.45, angle: -1.1, inPlay: true, delivered: true }),
    ];

    // Pre-aim a classic Come-Around Draw past the center guard that curls into the 4-foot when swept!
    const drawCall = solveDrawDeliveryForTarget(-2.2, -0.35, 1);
    state.playerControls.aimAngleRad = -0.095;
    state.playerControls.weightFraction = 0.62;
    state.playerControls.curlTurnSign = 1;
    state.phase = 'AIMING';
    refreshAimPreviews(state);
    state.skipRecommendation = {
      ...drawCall,
      targetX: 0.15,
      targetY: -0.15,
      callTitle: 'COME-AROUND BUTTON DRAW',
      callDetail: 'Hold SPACE to sweep past center guard onto the tee',
    };
    state.bannerMessage = 'DRILL 1: COME-AROUND DRAW — PRESS SPACE TO LAUNCH, THEN HOLD SPACE TO SWEEP!';
    state.bannerTimerSec = 8.0;
    return;
  }

  if (drillName === 'double-takeout' || drillName === '2') {
    // End 7 of 8: Zoomed House Double-Takeout setup!
    state.currentEnd = 7;
    state.hammerTeam = 'amber';
    state.scores = { ruby: 7, amber: 4 };
    state.endHistory = [
      { ruby: 2, amber: 0 },
      { ruby: 0, amber: 2 },
      { ruby: 1, amber: 0 },
      { ruby: 0, amber: 2 },
      { ruby: 2, amber: 0 },
      { ruby: 2, amber: 0 },
      null,
      null,
    ];
    state.stonesDelivered = 12; // Stone 13 of 16 (Ruby throw — Amber has hammer so Ruby is even index!)
    state.currentTurnTeam = 'ruby';
    state.cameraTargetZoom = 1;
    state.cameraZoomProgress = 1;
    state.camera = computeCameraProjection(1);

    const primaryTarget = createCurlingStone({
      id: 'd2_a1',
      team: 'amber',
      x: -1.95,
      y: -0.62,
      angle: 0.4,
      inPlay: true,
      delivered: true,
    });
    const backAmber = createCurlingStone({
      id: 'd2_a2',
      team: 'amber',
      x: 0.55,
      y: -1.78,
      angle: -0.7,
      inPlay: true,
      delivered: true,
    });

    state.stones = [
      createCurlingStone({ id: 'd2_g1', team: 'ruby', x: -10.4, y: 2.35, angle: 0.2, inPlay: true, delivered: true }),
      primaryTarget,
      backAmber,
      createCurlingStone({ id: 'd2_r_shot', team: 'ruby', x: 0.62, y: 0.34, angle: -0.3, inPlay: true, delivered: true }), // 0.21 ft to pin!
      createCurlingStone({ id: 'd2_r2', team: 'ruby', x: 2.85, y: 2.05, angle: 1.1, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd2_a3', team: 'amber', x: 3.95, y: -0.85, angle: 0.9, inPlay: true, delivered: true }),
    ];

    const hitCall = solveTakeoutDeliveryForTarget(primaryTarget, {
      rollOffsetRatio: 0.34,
      curlTurnSign: 1,
      weightFraction: 0.86,
    });
    state.playerControls.aimAngleRad = hitCall.aimAngleRad;
    state.playerControls.weightFraction = 0.86;
    state.playerControls.curlTurnSign = 1;
    state.phase = 'AIMING';
    refreshAimPreviews(state);
    state.bannerMessage = 'DRILL 2: ANGLED DOUBLE-TAKEOUT (86% CONTROL WEIGHT) — PRESS SPACE!';
    state.bannerTimerSec = 8.0;
    return;
  }

  if (drillName === 'biter-measure' || drillName === '3') {
    // End 6 Complete: Biter Caliper Measurement in Zoomed House!
    state.currentEnd = 6;
    state.hammerTeam = 'ruby';
    state.scores = { ruby: 5, amber: 4 };
    state.endHistory = [
      { ruby: 2, amber: 0 },
      { ruby: 0, amber: 2 },
      { ruby: 1, amber: 0 },
      { ruby: 0, amber: 2 },
      { ruby: 2, amber: 0 },
      null,
      null,
      null,
    ];
    state.stonesDelivered = 16;
    state.cameraTargetZoom = 1;
    state.cameraZoomProgress = 1;
    state.camera = computeCameraProjection(1, 3.1);

    state.stones = [
      createCurlingStone({ id: 'd3_r1', team: 'ruby', x: -0.68, y: 0.52, angle: 0.3, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd3_r2', team: 'ruby', x: -2.42, y: -1.68, angle: -0.6, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd3_a1', team: 'amber', x: -1.95, y: 2.58, angle: 1.1, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd3_a2', team: 'amber', x: 2.85, y: -2.35, angle: -0.9, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd3_r3', team: 'ruby', x: -4.65, y: 1.95, angle: 0.8, inPlay: true, delivered: true }),
      createCurlingStone({ id: 'd3_g1', team: 'amber', x: -9.6, y: -0.45, angle: 0.2, inPlay: true, delivered: true }),
    ];

    concludeCurrentEnd(state);
    // Position House Zoom focus slightly right so the entire house sits cleanly to the left of the summary card!
    state.camera = computeCameraProjection(1, 3.1);
    state.caliperAngleRad = 2.18;
  }
}

export function advanceBonspielFrame(state, dt, audio) {
  if (state.bannerTimerSec > 0) {
    state.bannerTimerSec = Math.max(0, state.bannerTimerSec - dt);
  }

  // Smooth camera zoom interpolation
  const zoomDiff = state.cameraTargetZoom - state.cameraZoomProgress;
  if (Math.abs(zoomDiff) > 0.001) {
    state.cameraZoomProgress += zoomDiff * Math.min(1, dt * 6.5);
    const focusX = state.phase === 'END_MEASURE' || state.phase === 'MATCH_OVER' ? 3.1 : SHEET_DIMENSIONS.houseZoomFocusXFt;
    state.camera = computeCameraProjection(state.cameraZoomProgress, focusX);
  } else if (state.phase === 'END_MEASURE' || state.phase === 'MATCH_OVER') {
    state.camera = computeCameraProjection(state.cameraZoomProgress, 3.1);
  }

  // Advance impact frost spray & shockwaves
  for (let i = state.impactEffects.length - 1; i >= 0; i -= 1) {
    state.impactEffects[i].ageSec += dt;
    if (state.impactEffects[i].ageSec >= state.impactEffects[i].durationSec) {
      state.impactEffects.splice(i, 1);
    }
  }

  decayThermalMeltTrail(state.sweepState, dt);

  if (state.phase === 'END_MEASURE' || state.phase === 'MATCH_OVER') {
    state.caliperAngleRad += dt * 0.85;
    updateSlidingRoarAndSweepAudio(audio, { maxStoneSpeedFtS: 0, isSweeping: false, dt });
    return;
  }

  if (state.phase === 'AIMING') {
    updateSlidingRoarAndSweepAudio(audio, { maxStoneSpeedFtS: 0, isSweeping: false, dt });
    if (state.currentTurnTeam === 'amber') {
      state.aiThinkTimerSec -= dt;
      if (state.aiThinkTimerSec <= 0 && state.aiPlannedShot) {
        triggerStoneDelivery(state, state.aiPlannedShot);
      }
    }
    return;
  }

  if (state.phase === 'DELIVERING') {
    const isPlayerTurn = state.currentTurnTeam === 'ruby';
    const sweepingNow = isPlayerTurn
      ? Boolean(state.playerControls.isSweepKeyHeld || state.playerControls.isSweepMouseHeld)
      : shouldAiSweepSlidingStone(state.activeDeliveredStone, state.aiPlannedShot);

    const stepResult = stepSheetPhysicsFrame({
      stones: state.stones,
      activeDeliveredStone: state.activeDeliveredStone,
      sweepState: state.sweepState,
      isSweepingHeld: sweepingNow,
      dt,
    });

    for (const impact of stepResult.collisions) {
      spawnImpactFrostEffect(state, impact);
      playGraniteCollisionClack(audio, impact.impactSpeedFtS);
    }

    let maxSpeed = 0;
    for (const st of state.stones) {
      if (st.inPlay) {
        maxSpeed = Math.max(maxSpeed, Math.hypot(st.vx, st.vy));
      }
    }
    updateSlidingRoarAndSweepAudio(audio, {
      maxStoneSpeedFtS: maxSpeed,
      isSweeping: Boolean(state.sweepState.active),
      dt,
    });

    if (!stepResult.anyMoving) {
      const fgz = enforceFreeGuardZoneViolation({
        stones: state.stones,
        deliveredStone: state.activeDeliveredStone,
        stonesDeliveredBeforeShot: state.stonesDelivered,
        protectedGuardsSnapshot: state.protectedGuardsSnapshot,
      });

      if (fgz.violated) {
        state.bannerMessage = '5-ROCK FREE GUARD ZONE VIOLATION! GUARD RESTORED & SHOOTER REMOVED.';
        state.bannerTimerSec = 4.5;
      } else if (stepResult.removedStones.some((r) => r.reason === 'short-of-hog')) {
        state.bannerMessage = 'HOG LINE VIOLATION — STONE FAILED TO CLEAR FAR HOG LINE.';
        state.bannerTimerSec = 3.5;
      }

      state.stonesDelivered += 1;
      if (state.stonesDelivered >= 16) {
        concludeCurrentEnd(state, (pts) => playEndScoredBellChime(audio, pts));
      } else {
        prepareNextThrowTurn(state);
      }
    }
  }
}

function advanceAfterEndOverlay(state) {
  if (state.phase === 'MATCH_OVER' || state.currentEnd >= state.totalEnds) {
    const fresh = createBonspielMatchState(Date.now() & 0xffffffff);
    Object.assign(state, fresh);
    return;
  }
  const nextHammer = state.endSummary ? state.endSummary.nextHammerTeam : state.hammerTeam;
  setupFreshEnd(state, state.currentEnd + 1, nextHammer);
}

export function mountTimberlineCurlingGame(canvas) {
  const ctx = canvas.getContext('2d');
  const surfaceCache = createRinkSurfaceCache();
  const audio = createCurlingAudioEngine();

  const params = new URLSearchParams(window.location.search);
  const seedParam = Number.parseInt(params.get('seed') ?? '20261230', 10);
  const state = createBonspielMatchState(Number.isFinite(seedParam) ? seedParam : 20261230);

  const requestedDrill = params.get('drill');
  if (requestedDrill) {
    loadTacticalScenarioDrill(state, requestedDrill);
  }

  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_WIDTH,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_HEIGHT,
    };
  }

  let draggingWeight = false;

  canvas.addEventListener('pointerdown', (ev) => {
    audio.unlock();
    const pt = toCanvasCoords(ev.clientX, ev.clientY);
    const hudHit = hitTestHudControls(pt.x, pt.y, state.phase);

    if (hudHit) {
      if (hudHit.control === 'weight' && state.phase === 'AIMING') {
        draggingWeight = true;
        state.playerControls.weightFraction = hudHit.value;
        refreshAimPreviews(state);
      } else if (hudHit.control === 'curl-toggle' && state.phase === 'AIMING') {
        state.playerControls.curlTurnSign *= -1;
        refreshAimPreviews(state);
      } else if (hudHit.control === 'sweep-hold') {
        state.playerControls.isSweepMouseHeld = true;
      } else if (hudHit.control === 'zoom-toggle') {
        state.cameraTargetZoom = state.cameraTargetZoom > 0.5 ? 0 : 1;
      } else if (hudHit.control === 'skip-snap' && state.phase === 'AIMING' && state.skipRecommendation) {
        state.playerControls.aimAngleRad = state.skipRecommendation.aimAngleRad;
        state.playerControls.weightFraction = state.skipRecommendation.weightFraction;
        state.playerControls.curlTurnSign = state.skipRecommendation.curlTurnSign;
        refreshAimPreviews(state);
      } else if (hudHit.control === 'primary-action') {
        if (state.phase === 'AIMING' && state.currentTurnTeam === 'ruby') {
          triggerStoneDelivery(state, state.playerControls);
        } else if (state.phase === 'END_MEASURE' || state.phase === 'MATCH_OVER') {
          advanceAfterEndOverlay(state);
        }
      } else if (hudHit.control === 'next-end') {
        advanceAfterEndOverlay(state);
      } else if (hudHit.control === 'restart') {
        Object.assign(state, createBonspielMatchState(Date.now() & 0xffffffff));
      }
      return;
    }

    // Clicking on the rink floor
    if (pt.y > SCOREBOARD_TOP_HEIGHT && pt.y < HUD_BOTTOM_TOP) {
      if (state.phase === 'AIMING' && state.currentTurnTeam === 'ruby') {
        if (ev.button === 2) {
          state.playerControls.curlTurnSign *= -1;
          refreshAimPreviews(state);
        } else {
          triggerStoneDelivery(state, state.playerControls);
        }
      } else if (state.phase === 'DELIVERING' && state.currentTurnTeam === 'ruby') {
        state.playerControls.isSweepMouseHeld = true;
      } else if (state.phase === 'END_MEASURE' || state.phase === 'MATCH_OVER') {
        advanceAfterEndOverlay(state);
      }
    }
  });

  window.addEventListener('pointermove', (ev) => {
    const pt = toCanvasCoords(ev.clientX, ev.clientY);
    if (draggingWeight && state.phase === 'AIMING') {
      const hit = hitTestHudControls(pt.x, HUD_BOTTOM_TOP + 50, state.phase);
      if (hit && hit.control === 'weight') {
        state.playerControls.weightFraction = hit.value;
        refreshAimPreviews(state);
      }
      return;
    }

    if (
      state.phase === 'AIMING' &&
      state.currentTurnTeam === 'ruby' &&
      pt.y > SCOREBOARD_TOP_HEIGHT &&
      pt.y < HUD_BOTTOM_TOP
    ) {
      const sheetPt = canvasToSheetFeet(pt.x, pt.y, state.camera);
      const dx = Math.max(12, sheetPt.x - SHEET_DIMENSIONS.launchHackXFt);
      // Compensate natural curl so cursor directly guides where the stone finishes laterally
      const zeroAngleProbe = predictDeliveryPath({
        aimAngleRad: 0,
        weightFraction: state.playerControls.weightFraction,
        curlTurnSign: state.playerControls.curlTurnSign,
        sweepingActive: false,
        sampleIntervalSteps: 10,
      });
      const rawAim = Math.atan2(sheetPt.y - zeroAngleProbe.finalY * 0.75, dx);
      state.playerControls.aimAngleRad = Math.max(-0.24, Math.min(0.24, rawAim));
      refreshAimPreviews(state);
    }
  });

  window.addEventListener('pointerup', () => {
    draggingWeight = false;
    state.playerControls.isSweepMouseHeld = false;
  });

  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

  canvas.addEventListener(
    'wheel',
    (ev) => {
      if (state.phase === 'AIMING' && state.currentTurnTeam === 'ruby') {
        ev.preventDefault();
        const delta = ev.deltaY < 0 ? 0.025 : -0.025;
        state.playerControls.weightFraction = Math.max(
          0.16,
          Math.min(0.99, state.playerControls.weightFraction + delta)
        );
        refreshAimPreviews(state);
      }
    },
    { passive: false }
  );

  window.addEventListener('keydown', (ev) => {
    audio.unlock();
    const code = ev.code;

    if (code === 'KeyZ') {
      state.cameraTargetZoom = state.cameraTargetZoom > 0.5 ? 0 : 1;
      return;
    }
    if (code === 'KeyM') {
      audio.setMuted(!audio.isMuted());
      return;
    }
    if (code === 'KeyR') {
      Object.assign(state, createBonspielMatchState(Date.now() & 0xffffffff));
      return;
    }
    if (code === 'Digit1') {
      loadTacticalScenarioDrill(state, 'sweep-draw');
      return;
    }
    if (code === 'Digit2') {
      loadTacticalScenarioDrill(state, 'double-takeout');
      return;
    }
    if (code === 'Digit3') {
      loadTacticalScenarioDrill(state, 'biter-measure');
      return;
    }

    if (state.phase === 'END_MEASURE' || state.phase === 'MATCH_OVER') {
      if (code === 'Space' || code === 'Enter') {
        ev.preventDefault();
        advanceAfterEndOverlay(state);
      }
      return;
    }

    if (state.phase === 'AIMING' && state.currentTurnTeam === 'ruby') {
      if (code === 'ArrowUp' || code === 'KeyW') {
        ev.preventDefault();
        state.playerControls.aimAngleRad = Math.max(-0.24, state.playerControls.aimAngleRad - 0.008);
        refreshAimPreviews(state);
      } else if (code === 'ArrowDown' || code === 'KeyS') {
        ev.preventDefault();
        state.playerControls.aimAngleRad = Math.min(0.24, state.playerControls.aimAngleRad + 0.008);
        refreshAimPreviews(state);
      } else if (code === 'ArrowLeft' || code === 'KeyA') {
        ev.preventDefault();
        state.playerControls.weightFraction = Math.max(0.16, state.playerControls.weightFraction - 0.02);
        refreshAimPreviews(state);
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        ev.preventDefault();
        state.playerControls.weightFraction = Math.min(0.99, state.playerControls.weightFraction + 0.02);
        refreshAimPreviews(state);
      } else if (code === 'KeyQ' || code === 'KeyE') {
        state.playerControls.curlTurnSign *= -1;
        refreshAimPreviews(state);
      } else if (code === 'KeyT' && state.skipRecommendation) {
        state.playerControls.aimAngleRad = state.skipRecommendation.aimAngleRad;
        state.playerControls.weightFraction = state.skipRecommendation.weightFraction;
        state.playerControls.curlTurnSign = state.skipRecommendation.curlTurnSign;
        refreshAimPreviews(state);
      } else if (code === 'Space' || code === 'Enter') {
        ev.preventDefault();
        if (!ev.repeat) {
          triggerStoneDelivery(state, state.playerControls);
        }
      }
      return;
    }

    if (state.phase === 'DELIVERING') {
      if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') {
        ev.preventDefault();
        state.playerControls.isSweepKeyHeld = true;
      }
    }
  });

  window.addEventListener('keyup', (ev) => {
    if (ev.code === 'Space' || ev.code === 'KeyW' || ev.code === 'ArrowUp') {
      state.playerControls.isSweepKeyHeld = false;
    }
  });

  const FIXED_STEP = 1 / 60;
  let accumulator = 0;
  let prevNow = performance.now();

  function renderFrame() {
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    renderClubHangScoreboard(ctx, state);
    renderCurlingHallScene(ctx, state, surfaceCache);
    if (state.phase === 'END_MEASURE') {
      renderEndMeasureOverlay(ctx, state);
    } else if (state.phase === 'MATCH_OVER') {
      renderBonspielFinalOverlay(ctx, state);
    }
    renderShotAndSweepHud(ctx, state);
  }

  function tick(now) {
    requestAnimationFrame(tick);
    const elapsed = Math.min(0.1, Math.max(0, (now - prevNow) / 1000));
    prevNow = now;
    accumulator += elapsed;

    while (accumulator >= FIXED_STEP) {
      advanceBonspielFrame(state, FIXED_STEP, audio);
      accumulator -= FIXED_STEP;
    }
    renderFrame();
  }

  renderFrame();
  window.__timberlineCurling = { state, advanceFrame: (dt) => advanceBonspielFrame(state, dt, audio), renderFrame };
  requestAnimationFrame(tick);
}

if (typeof document !== 'undefined') {
  const canvasEl = document.getElementById('curling-rink-canvas');
  if (canvasEl) {
    mountTimberlineCurlingGame(canvasEl);
  }
}
