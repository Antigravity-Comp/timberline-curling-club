// World Curling sheet geometry (in feet around the Far Tee Button at (0, 0)),
// canvas viewport mapping for 1280x800, weight presets, and team granite profiles.

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 800;

export const SCOREBOARD_TOP_HEIGHT = 112;
export const HUD_BOTTOM_TOP = 696;
export const HUD_BOTTOM_HEIGHT = CANVAS_HEIGHT - HUD_BOTTOM_TOP;

export const SHEET_DIMENSIONS = Object.freeze({
  halfWidthFt: 7.5,
  widthFt: 15.0,
  launchHackXFt: -36.5,
  releaseLineXFt: -29.5,
  farHogLineXFt: -21.0,
  teeLineXFt: 0.0,
  backLineXFt: 6.0,
  farHackXFt: 8.4,
  backBumperXFt: 9.3,
  visibleMinXFt: -38.5,
  visibleMaxXFt: 9.5,
  ring12RadiusFt: 6.0,
  ring8RadiusFt: 4.0,
  ring4RadiusFt: 2.0,
  buttonRadiusFt: 0.52,
  pinRadiusFt: 0.08,
  stoneRadiusFt: 0.50,
  stoneMassKg: 19.96,
  freeGuardRocksCount: 5,
  fullViewPxPerFt: 24.0,
  fullViewButtonCanvasX: 988,
  fullViewCenterCanvasY: 404,
  houseZoomScale: 1.78,
  houseZoomFocusXFt: -3.2,
});

export const TEAM_PROFILES = Object.freeze({
  ruby: {
    id: 'ruby',
    name: 'RUBY',
    clubTitle: 'TIMBERLINE RUBY',
    roleLabel: 'YOU',
    capFill: '#c92539',
    capHighlight: '#f05467',
    capShadow: '#7d1120',
    handleFill: '#f4c44e',
    bandAccent: '#e23b50',
    badgeText: '#ffeef0',
  },
  amber: {
    id: 'amber',
    name: 'AMBER',
    clubTitle: 'NORTHWOOD AMBER',
    roleLabel: 'SKIP AI',
    capFill: '#df9516',
    capHighlight: '#ffbe42',
    capShadow: '#8c5806',
    handleFill: '#22313f',
    bandAccent: '#f5b12e',
    badgeText: '#fff8e6',
  },
});

export const WEIGHT_PRESETS = Object.freeze([
  { id: 'guard', label: 'GUARD', shortLabel: 'GUARD', fraction: 0.36, description: 'High Free Guard Zone cover' },
  { id: 'draw', label: 'DRAW', shortLabel: 'DRAW', fraction: 0.60, description: 'Button draw weight around cover' },
  { id: 'hack', label: 'HACK', shortLabel: 'HACK', fraction: 0.72, description: 'Back-ring tap & freeze weight' },
  { id: 'control', label: 'CONTROL TAKEOUT', shortLabel: 'CONTROL', fraction: 0.86, description: 'Crisp takeout with shooter roll' },
  { id: 'peel', label: 'PEEL', shortLabel: 'PEEL', fraction: 0.98, description: 'Heavy guard peel & double clearing' },
]);

export function describeWeightZone(weightFraction) {
  if (weightFraction < 0.46) return WEIGHT_PRESETS[0];
  if (weightFraction < 0.67) return WEIGHT_PRESETS[1];
  if (weightFraction < 0.79) return WEIGHT_PRESETS[2];
  if (weightFraction < 0.93) return WEIGHT_PRESETS[3];
  return WEIGHT_PRESETS[4];
}

export function computeCameraProjection(zoomProgress = 0, focusXFt = SHEET_DIMENSIONS.houseZoomFocusXFt) {
  const clamped = Math.max(0, Math.min(1, zoomProgress));
  const scale = SHEET_DIMENSIONS.fullViewPxPerFt * (1 + (SHEET_DIMENSIONS.houseZoomScale - 1) * clamped);
  const fullOriginX = SHEET_DIMENSIONS.fullViewButtonCanvasX;
  const zoomedOriginX = CANVAS_WIDTH * 0.5 - focusXFt * (SHEET_DIMENSIONS.fullViewPxPerFt * SHEET_DIMENSIONS.houseZoomScale);
  const originX = fullOriginX + (zoomedOriginX - fullOriginX) * clamped;
  const originY = SHEET_DIMENSIONS.fullViewCenterCanvasY;
  return { scale, originX, originY, zoomProgress: clamped };
}

export function sheetFeetToCanvas(xFt, yFt, camera = computeCameraProjection(0)) {
  return {
    x: camera.originX + xFt * camera.scale,
    y: camera.originY + yFt * camera.scale,
  };
}

export function canvasToSheetFeet(canvasX, canvasY, camera = computeCameraProjection(0)) {
  return {
    x: (canvasX - camera.originX) / camera.scale,
    y: (canvasY - camera.originY) / camera.scale,
  };
}

export function distanceToTeePinFt(stone) {
  return Math.hypot(stone.x, stone.y);
}

export function isInsideHouse(stone) {
  return distanceToTeePinFt(stone) <= SHEET_DIMENSIONS.ring12RadiusFt + SHEET_DIMENSIONS.stoneRadiusFt;
}

export function isShortOfHogLine(stone) {
  return stone.x <= SHEET_DIMENSIONS.farHogLineXFt + SHEET_DIMENSIONS.stoneRadiusFt;
}

export function isOutOfBounds(stone) {
  const overBackLine = stone.x - SHEET_DIMENSIONS.stoneRadiusFt > SHEET_DIMENSIONS.backLineXFt;
  const touchesSideboard = Math.abs(stone.y) + SHEET_DIMENSIONS.stoneRadiusFt >= SHEET_DIMENSIONS.halfWidthFt;
  return overBackLine || touchesSideboard;
}

export function isInsideFreeGuardZone(stone) {
  if (!stone.inPlay) return false;
  const pastHog = !isShortOfHogLine(stone);
  const aheadOfTee = stone.x < SHEET_DIMENSIONS.teeLineXFt;
  const outsideHouse = !isInsideHouse(stone);
  return pastHog && aheadOfTee && outsideHouse;
}
