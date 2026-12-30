// Sub-stepped Ailsa granite circle-circle collision solver with tangential striking-band
// angular momentum transfer ("gear effect" & shooter roll), World Curling 5-Rock Free Guard
// Zone violation restoration, and end-of-end house biter measurement.

import {
  SHEET_DIMENSIONS,
  distanceToTeePinFt,
  isInsideFreeGuardZone,
  isInsideHouse,
  isOutOfBounds,
  isShortOfHogLine,
} from './sheet-regulation-constants.js';
import { advanceSlidingStone } from './stone-curl-physics.js';
import { applyBroomSweepStep, computeSweepMultipliers } from './pebble-ice-sweeping.js';

export const GRANITE_IMPACT_CONSTANTS = Object.freeze({
  restitution: 0.93,
  strikingBandFriction: 0.16,
  substepsPerFrame: 6,
});

export function resolveGranitePairImpact(stoneA, stoneB) {
  if (!stoneA.inPlay || !stoneB.inPlay) return null;

  const minDist = SHEET_DIMENSIONS.stoneRadiusFt * 2;
  const dx = stoneB.x - stoneA.x;
  const dy = stoneB.y - stoneA.y;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist || distSq < 1e-9) return null;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const tx = -ny;
  const ty = nx;

  // Separate overlapping granite striking bands symmetrically
  const overlap = minDist - dist;
  stoneA.x -= nx * overlap * 0.5;
  stoneA.y -= ny * overlap * 0.5;
  stoneB.x += nx * overlap * 0.5;
  stoneB.y += ny * overlap * 0.5;

  const rvx = stoneB.vx - stoneA.vx;
  const rvy = stoneB.vy - stoneA.vy;
  const relNormalVel = rvx * nx + rvy * ny;
  if (relNormalVel >= 0) return null;

  const e = GRANITE_IMPACT_CONSTANTS.restitution;
  // Equal-mass granite stones (m_A = m_B): normal impulse j_n = -(1 + e) * v_rel_n / 2
  const normalImpulse = -0.5 * (1 + e) * relNormalVel;

  // Tangential striking-band slip velocity (including handle rotation peripheral speed R * omega)
  const radius = SHEET_DIMENSIONS.stoneRadiusFt;
  const slipTangential = (rvx * tx + rvy * ty) - radius * (stoneA.omega + stoneB.omega);
  const maxTangentImpulse = GRANITE_IMPACT_CONSTANTS.strikingBandFriction * normalImpulse;
  // Effective tangential mass factor for two solid cylinders (I = 0.5 m R^2) is 1/6
  const unclampedTangent = -slipTangential / 6;
  const tangentImpulse = Math.max(-maxTangentImpulse, Math.min(maxTangentImpulse, unclampedTangent));

  const preAx = stoneA.vx;
  const preAy = stoneA.vy;

  stoneA.vx -= nx * normalImpulse + tx * tangentImpulse;
  stoneA.vy -= ny * normalImpulse + ty * tangentImpulse;
  stoneB.vx += nx * normalImpulse + tx * tangentImpulse;
  stoneB.vy += ny * normalImpulse + ty * tangentImpulse;

  // Solid cylinder angular impulse: delta_omega = (j_t * R) / (0.5 * R^2) = 2 * j_t / R
  const angularDelta = (2 * tangentImpulse) / radius;
  stoneA.omega -= angularDelta;
  stoneB.omega -= angularDelta;

  const contactX = (stoneA.x + stoneB.x) * 0.5;
  const contactY = (stoneA.y + stoneB.y) * 0.5;

  return {
    contactX,
    contactY,
    normalX: nx,
    normalY: ny,
    impactSpeedFtS: Math.abs(relNormalVel),
    impulse: normalImpulse,
    stoneAId: stoneA.id,
    stoneBId: stoneB.id,
    preShooterHeading: Math.atan2(preAy, preAx),
    postAHeading: Math.atan2(stoneA.vy, stoneA.vx),
    postBHeading: Math.atan2(stoneB.vy, stoneB.vx),
    postASpeed: Math.hypot(stoneA.vx, stoneA.vy),
    postBSpeed: Math.hypot(stoneB.vx, stoneB.vy),
  };
}

export function captureFreeGuardSnapshot(stones, throwingTeam) {
  const snapshot = new Map();
  for (const stone of stones) {
    if (stone.inPlay && stone.team !== throwingTeam && isInsideFreeGuardZone(stone)) {
      snapshot.set(stone.id, {
        x: stone.x,
        y: stone.y,
        angle: stone.angle,
      });
    }
  }
  return snapshot;
}

export function enforceFreeGuardZoneViolation({
  stones,
  deliveredStone,
  stonesDeliveredBeforeShot,
  protectedGuardsSnapshot,
}) {
  if (stonesDeliveredBeforeShot >= SHEET_DIMENSIONS.freeGuardRocksCount) {
    return { violated: false, restoredCount: 0 };
  }
  if (!protectedGuardsSnapshot || protectedGuardsSnapshot.size === 0) {
    return { violated: false, restoredCount: 0 };
  }

  let restoredCount = 0;
  for (const [guardId, savedPose] of protectedGuardsSnapshot.entries()) {
    const stone = stones.find((s) => s.id === guardId);
    if (stone && !stone.inPlay) {
      stone.x = savedPose.x;
      stone.y = savedPose.y;
      stone.angle = savedPose.angle;
      stone.vx = 0;
      stone.vy = 0;
      stone.omega = 0;
      stone.inPlay = true;
      restoredCount += 1;
    }
  }

  if (restoredCount > 0 && deliveredStone) {
    deliveredStone.inPlay = false;
    deliveredStone.vx = 0;
    deliveredStone.vy = 0;
    deliveredStone.omega = 0;
    return { violated: true, restoredCount };
  }

  return { violated: false, restoredCount: 0 };
}

export function stepSheetPhysicsFrame({
  stones,
  activeDeliveredStone,
  sweepState,
  isSweepingHeld,
  dt,
}) {
  const substeps = GRANITE_IMPACT_CONSTANTS.substepsPerFrame;
  const subDt = dt / substeps;
  const collisions = [];
  const removedStones = [];
  let anyMoving = false;

  for (let sub = 0; sub < substeps; sub += 1) {
    let activeSweepMult = computeSweepMultipliers(0);
    if (activeDeliveredStone && activeDeliveredStone.inPlay && sweepState) {
      activeSweepMult = applyBroomSweepStep(sweepState, activeDeliveredStone, isSweepingHeld, subDt);
    }

    for (let i = 0; i < stones.length; i += 1) {
      const stone = stones[i];
      if (!stone.inPlay) continue;
      const mult = stone === activeDeliveredStone ? activeSweepMult : computeSweepMultipliers(0);
      if (advanceSlidingStone(stone, subDt, mult)) {
        anyMoving = true;
      }
      if (isOutOfBounds(stone)) {
        stone.inPlay = false;
        stone.vx = 0;
        stone.vy = 0;
        stone.omega = 0;
        removedStones.push({ stone, reason: 'out-of-bounds' });
      }
    }

    for (let i = 0; i < stones.length; i += 1) {
      if (!stones[i].inPlay) continue;
      for (let j = i + 1; j < stones.length; j += 1) {
        if (!stones[j].inPlay) continue;
        const impact = resolveGranitePairImpact(stones[i], stones[j]);
        if (impact) {
          anyMoving = true;
          collisions.push(impact);
        }
      }
    }
  }

  // Once all stones come to rest, check whether the delivered stone failed to clear the Far Hog Line
  // (unless it struck another stone in play).
  if (!anyMoving && activeDeliveredStone && activeDeliveredStone.inPlay) {
    if (!activeDeliveredStone.hogCrossed && isShortOfHogLine(activeDeliveredStone)) {
      activeDeliveredStone.inPlay = false;
      removedStones.push({ stone: activeDeliveredStone, reason: 'short-of-hog' });
    }
  }

  return { anyMoving, collisions, removedStones };
}

export function measureClosestStones(stones) {
  const biting = stones
    .filter((s) => s.inPlay && isInsideHouse(s))
    .map((s) => ({
      stone: s,
      id: s.id,
      team: s.team,
      x: s.x,
      y: s.y,
      centerDistanceFt: distanceToTeePinFt(s),
      edgeGapToPinFt: Math.max(0, distanceToTeePinFt(s) - SHEET_DIMENSIONS.stoneRadiusFt),
    }))
    .sort((a, b) => a.centerDistanceFt - b.centerDistanceFt);

  return biting;
}

export function scoreCompletedEnd(stones, currentHammerTeam) {
  const ranked = measureClosestStones(stones);
  if (ranked.length === 0) {
    // Blank end: in World Curling traditional club rules, hammer stays with the team that held it!
    return {
      scoringTeam: null,
      points: 0,
      nextHammerTeam: currentHammerTeam,
      rankedHouseStones: [],
      oppositionClosestCenterFt: null,
    };
  }

  const winner = ranked[0].team;
  let points = 0;
  let oppositionClosestCenterFt = null;

  for (let i = 0; i < ranked.length; i += 1) {
    if (ranked[i].team === winner) {
      points += 1;
    } else {
      oppositionClosestCenterFt = ranked[i].centerDistanceFt;
      break;
    }
  }

  const otherTeam = winner === 'ruby' ? 'amber' : 'ruby';
  return {
    scoringTeam: winner,
    points,
    // Scoring team yields last-stone hammer advantage to the opponent for the next end!
    nextHammerTeam: otherTeam,
    rankedHouseStones: ranked,
    oppositionClosestCenterFt,
  };
}
