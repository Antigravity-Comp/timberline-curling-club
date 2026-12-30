// Asymmetric pebble-ice curling stone kinematics:
// Models speed-dependent pebble drag, late-breaking rotational curl (clockwise in-turn curls right/+y,
// counter-clockwise out-turn curls left/-y), handle spin evolution, and deterministic path prediction.

import { SHEET_DIMENSIONS } from './sheet-regulation-constants.js';
import { applyBroomSweepStep, computeSweepMultipliers, createSweepTrackState } from './pebble-ice-sweeping.js';

export const CURL_PHYSICS_CONSTANTS = Object.freeze({
  baseFrictionFtS2: 3.72,
  lowSpeedDragGain: 0.36,
  lowSpeedKneeFtS: 0.95,
  curlAccelCoeff: 0.42,
  lateBreakGain: 2.15,
  lateBreakKneeFtS: 1.55,
  spinDecayRate: 0.22,
  stopSpeedEpsilonFtS: 0.045,
  stopSpinEpsilonRadS: 0.04,
  minLaunchSpeedFtS: 11.2,
  drawButtonWeight: 0.60,
  drawButtonSpeedFtS: 16.79,
  maxPeelSpeedFtS: 28.6,
});

export function velocityForWeightFraction(weightFraction) {
  const w = Math.max(0, Math.min(1, weightFraction));
  // Smooth two-segment curve anchored so w = 0.60 stops cleanly on the Tee Button (x = 0 ft) unswept,
  // while 0.85..1.00 delivers realistic high-momentum takeout & peel speeds.
  if (w <= CURL_PHYSICS_CONSTANTS.drawButtonWeight) {
    const t = w / CURL_PHYSICS_CONSTANTS.drawButtonWeight;
    return (
      CURL_PHYSICS_CONSTANTS.minLaunchSpeedFtS +
      (CURL_PHYSICS_CONSTANTS.drawButtonSpeedFtS - CURL_PHYSICS_CONSTANTS.minLaunchSpeedFtS) * t
    );
  }
  const t = (w - CURL_PHYSICS_CONSTANTS.drawButtonWeight) / (1 - CURL_PHYSICS_CONSTANTS.drawButtonWeight);
  const curved = Math.pow(t, 1.18);
  return (
    CURL_PHYSICS_CONSTANTS.drawButtonSpeedFtS +
    (CURL_PHYSICS_CONSTANTS.maxPeelSpeedFtS - CURL_PHYSICS_CONSTANTS.drawButtonSpeedFtS) * curved
  );
}

export function createCurlingStone({
  id,
  team,
  stoneNumber = 1,
  x = SHEET_DIMENSIONS.launchHackXFt,
  y = 0,
  vx = 0,
  vy = 0,
  omega = 0,
  angle = 0,
  inPlay = true,
  delivered = false,
}) {
  return {
    id,
    team,
    stoneNumber,
    x,
    y,
    vx,
    vy,
    omega,
    angle,
    inPlay,
    delivered,
    hogCrossed: x > SHEET_DIMENSIONS.farHogLineXFt + SHEET_DIMENSIONS.stoneRadiusFt,
    breadcrumbPath: delivered ? [{ x, y }] : [],
  };
}

export function launchDeliveredStone(stone, { aimAngleRad, weightFraction, curlTurnSign, initialYFt = 0 }) {
  const speed = velocityForWeightFraction(weightFraction);
  const turn = curlTurnSign >= 0 ? 1 : -1;
  stone.x = SHEET_DIMENSIONS.launchHackXFt;
  stone.y = Math.max(-2.2, Math.min(2.2, initialYFt));
  stone.vx = Math.cos(aimAngleRad) * speed;
  stone.vy = Math.sin(aimAngleRad) * speed;
  // Typical curling handle rotation: ~2.5 to 3.5 full rotations down the sheet
  stone.omega = turn * 2.85;
  stone.angle = turn > 0 ? -0.45 : 0.45;
  stone.inPlay = true;
  stone.delivered = true;
  stone.hogCrossed = false;
  stone.breadcrumbPath = [{ x: stone.x, y: stone.y }];
  return stone;
}

export function computePebbleFrictionAndCurl(vx, vy, omega, sweepMultipliers = { dragMultiplier: 1, curlMultiplier: 1 }) {
  const speed = Math.hypot(vx, vy);
  if (speed <= CURL_PHYSICS_CONSTANTS.stopSpeedEpsilonFtS) {
    return { ax: 0, ay: 0, speed: 0 };
  }

  const ux = vx / speed;
  const uy = vy / speed;
  // Right-hand perpendicular vector (+y when moving +x): clockwise (+omega) curls toward +perp!
  const perpX = -uy;
  const perpY = ux;

  const dragMag =
    CURL_PHYSICS_CONSTANTS.baseFrictionFtS2 *
    (1 + CURL_PHYSICS_CONSTANTS.lowSpeedDragGain / (speed + CURL_PHYSICS_CONSTANTS.lowSpeedKneeFtS)) *
    sweepMultipliers.dragMultiplier;

  const spinSign = Math.abs(omega) > 0.03 ? Math.sign(omega) : 0;
  const spinEngagement = Math.min(1.25, Math.abs(omega) / 1.8);
  const speedEngagement = speed / (speed + 0.55);
  const lateBreakFactor = 1 + CURL_PHYSICS_CONSTANTS.lateBreakGain / (speed + CURL_PHYSICS_CONSTANTS.lateBreakKneeFtS);

  const curlMag =
    spinSign *
    spinEngagement *
    CURL_PHYSICS_CONSTANTS.curlAccelCoeff *
    speedEngagement *
    lateBreakFactor *
    sweepMultipliers.curlMultiplier;

  return {
    ax: -ux * dragMag + perpX * curlMag,
    ay: -uy * dragMag + perpY * curlMag,
    speed,
  };
}

export function advanceSlidingStone(stone, dt, sweepMultipliers = { dragMultiplier: 1, curlMultiplier: 1 }) {
  if (!stone.inPlay) return false;

  const speedBefore = Math.hypot(stone.vx, stone.vy);
  if (speedBefore <= CURL_PHYSICS_CONSTANTS.stopSpeedEpsilonFtS) {
    stone.vx = 0;
    stone.vy = 0;
    if (Math.abs(stone.omega) > CURL_PHYSICS_CONSTANTS.stopSpinEpsilonRadS) {
      stone.omega *= Math.max(0, 1 - 6.0 * dt);
      stone.angle += stone.omega * dt;
      return true;
    }
    stone.omega = 0;
    return false;
  }

  const { ax, ay } = computePebbleFrictionAndCurl(stone.vx, stone.vy, stone.omega, sweepMultipliers);
  const nextVx = stone.vx + ax * dt;
  const nextVy = stone.vy + ay * dt;

  // Prevent friction reversal overshoot across zero velocity
  if (nextVx * stone.vx + nextVy * stone.vy <= 0) {
    stone.x += 0.5 * stone.vx * dt;
    stone.y += 0.5 * stone.vy * dt;
    stone.vx = 0;
    stone.vy = 0;
    stone.omega = 0;
    return false;
  }

  stone.x += 0.5 * (stone.vx + nextVx) * dt;
  stone.y += 0.5 * (stone.vy + nextVy) * dt;
  stone.vx = nextVx;
  stone.vy = nextVy;

  stone.angle += stone.omega * dt;
  const spinDamp = Math.max(0, 1 - CURL_PHYSICS_CONSTANTS.spinDecayRate * dt * sweepMultipliers.dragMultiplier);
  stone.omega *= spinDamp;

  if (stone.x > SHEET_DIMENSIONS.farHogLineXFt + SHEET_DIMENSIONS.stoneRadiusFt) {
    stone.hogCrossed = true;
  }

  const crumbCount = stone.breadcrumbPath.length;
  const lastCrumb = crumbCount > 0 ? stone.breadcrumbPath[crumbCount - 1] : null;
  if (!lastCrumb || Math.hypot(stone.x - lastCrumb.x, stone.y - lastCrumb.y) >= 0.45) {
    stone.breadcrumbPath.push({ x: stone.x, y: stone.y });
    if (stone.breadcrumbPath.length > 140) stone.breadcrumbPath.shift();
  }

  return true;
}

export function predictDeliveryPath({
  aimAngleRad,
  weightFraction,
  curlTurnSign,
  initialYFt = 0,
  sweepingActive = false,
  sampleIntervalSteps = 3,
}) {
  const probe = createCurlingStone({
    id: 'probe',
    team: 'ruby',
    delivered: true,
  });
  launchDeliveredStone(probe, { aimAngleRad, weightFraction, curlTurnSign, initialYFt });

  const sweepSim = createSweepTrackState();
  const points = [{ x: probe.x, y: probe.y }];
  const dt = 1 / 60;

  for (let step = 1; step <= 600; step += 1) {
    const mult = sweepingActive
      ? applyBroomSweepStep(sweepSim, probe, true, dt)
      : computeSweepMultipliers(0);
    const moving = advanceSlidingStone(probe, dt, mult);
    if (step % sampleIntervalSteps === 0 || !moving) {
      points.push({ x: probe.x, y: probe.y });
    }
    if (!moving) break;
    if (
      probe.x - SHEET_DIMENSIONS.stoneRadiusFt > SHEET_DIMENSIONS.backLineXFt ||
      Math.abs(probe.y) + SHEET_DIMENSIONS.stoneRadiusFt >= SHEET_DIMENSIONS.halfWidthFt
    ) {
      break;
    }
  }

  return {
    points,
    finalX: probe.x,
    finalY: probe.y,
  };
}
