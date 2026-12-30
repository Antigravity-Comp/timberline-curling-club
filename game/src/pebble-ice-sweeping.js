// Thermal pebble-ice broom sweeping model:
// Vigorous brushing warms the micro-pebble ice crowns ahead of the stone, creating a transient
// microscopic melt film that lowers sliding friction (extending stone carry) and reduces curl
// curvature (holding the delivery line straighter past guards).

import { SHEET_DIMENSIONS } from './sheet-regulation-constants.js';

export const SWEEP_PHYSICS_PARAMS = Object.freeze({
  maxDragReduction: 0.24,
  maxCurlReduction: 0.38,
  heatRiseRatePerSec: 6.8,
  heatCoolRatePerSec: 3.4,
  scrubFrequencyHz: 7.4,
  broomLeadDistanceFt: 1.28,
  maxTrailSegments: 260,
  trailThermalFadePerSec: 0.14,
});

export function createSweepTrackState() {
  return {
    active: false,
    thermalFilm: 0,
    scrubPhaseRad: 0,
    sweptDistanceFt: 0,
    estimatedCarryGainFt: 0,
    estimatedLineHoldFt: 0,
    segments: [],
    lastSampleX: null,
    lastSampleY: null,
  };
}

export function computeSweepMultipliers(thermalFilm) {
  const film = Math.max(0, Math.min(1, thermalFilm));
  return {
    dragMultiplier: 1 - SWEEP_PHYSICS_PARAMS.maxDragReduction * film,
    curlMultiplier: 1 - SWEEP_PHYSICS_PARAMS.maxCurlReduction * film,
  };
}

export function applyBroomSweepStep(sweepState, stone, isBrushing, dt) {
  const speed = Math.hypot(stone.vx, stone.vy);
  const eligibleOnSheet =
    stone.inPlay &&
    speed > 0.25 &&
    stone.x > SHEET_DIMENSIONS.launchHackXFt + 2.5 &&
    stone.x < SHEET_DIMENSIONS.backLineXFt + 0.5;

  const activelyScrubbing = Boolean(isBrushing && eligibleOnSheet);
  sweepState.active = activelyScrubbing;

  if (activelyScrubbing) {
    sweepState.thermalFilm = Math.min(
      1,
      sweepState.thermalFilm + SWEEP_PHYSICS_PARAMS.heatRiseRatePerSec * dt
    );
    sweepState.scrubPhaseRad += Math.PI * 2 * SWEEP_PHYSICS_PARAMS.scrubFrequencyHz * dt;
    const stepDist = speed * dt;
    sweepState.sweptDistanceFt += stepDist;
    sweepState.estimatedCarryGainFt += stepDist * 0.27 * sweepState.thermalFilm;
    sweepState.estimatedLineHoldFt += stepDist * 0.048 * sweepState.thermalFilm;
  } else {
    sweepState.thermalFilm = Math.max(
      0,
      sweepState.thermalFilm - SWEEP_PHYSICS_PARAMS.heatCoolRatePerSec * dt
    );
    sweepState.scrubPhaseRad += Math.PI * 2 * 1.6 * dt;
  }

  // Record visible melt-pebble ribbon segments whenever thermal film is warm on the ice
  if (eligibleOnSheet && sweepState.thermalFilm > 0.08) {
    const movedEnough =
      sweepState.lastSampleX === null ||
      Math.hypot(stone.x - sweepState.lastSampleX, stone.y - sweepState.lastSampleY) >= 0.24;

    if (movedEnough) {
      const heading = Math.atan2(stone.vy, stone.vx);
      sweepState.segments.push({
        x: stone.x,
        y: stone.y,
        heading,
        heat: sweepState.thermalFilm,
        scrubSin: Math.sin(sweepState.scrubPhaseRad),
        ageSec: 0,
      });
      sweepState.lastSampleX = stone.x;
      sweepState.lastSampleY = stone.y;

      if (sweepState.segments.length > SWEEP_PHYSICS_PARAMS.maxTrailSegments) {
        sweepState.segments.shift();
      }
    }
  }

  return computeSweepMultipliers(sweepState.thermalFilm);
}

export function decayThermalMeltTrail(sweepState, dt) {
  for (let i = sweepState.segments.length - 1; i >= 0; i -= 1) {
    const seg = sweepState.segments[i];
    seg.ageSec += dt;
    seg.heat = Math.max(0.18, seg.heat - SWEEP_PHYSICS_PARAMS.trailThermalFadePerSec * dt * 0.35);
  }
}

export function sampleBroomScrubPose(sweepState, stone) {
  const speed = Math.hypot(stone.vx, stone.vy);
  if (!stone.inPlay || speed < 0.2) {
    return null;
  }
  const ux = stone.vx / speed;
  const uy = stone.vy / speed;
  const px = -uy;
  const py = ux;

  const amplitudeFt = sweepState.active ? 0.56 : 0.14;
  const oscillation = Math.sin(sweepState.scrubPhaseRad) * amplitudeFt;
  const secondaryOsc = Math.cos(sweepState.scrubPhaseRad + 1.25) * amplitudeFt;

  const leadCenterX = stone.x + ux * SWEEP_PHYSICS_PARAMS.broomLeadDistanceFt;
  const leadCenterY = stone.y + uy * SWEEP_PHYSICS_PARAMS.broomLeadDistanceFt;

  return {
    active: sweepState.active,
    heat: sweepState.thermalFilm,
    heading: Math.atan2(uy, ux),
    leadBroom: {
      x: leadCenterX + px * (oscillation - 0.18),
      y: leadCenterY + py * (oscillation - 0.18),
      shaftSide: -1,
    },
    secondBroom: {
      x: leadCenterX + ux * 0.52 + px * (secondaryOsc + 0.18),
      y: leadCenterY + uy * 0.52 + py * (secondaryOsc + 0.18),
      shaftSide: 1,
    },
  };
}
