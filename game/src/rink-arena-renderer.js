// Timberline Curling Club — 2D Canvas Overhead Rink & Stone Renderer:
// Renders spruce lodge walkways, cedar bumpers, cached micro-pebble ice surface,
// sub-ice club crest & Olympic house rings, thermal sweep melt ribbons, twin scrubbing
// brooms, Ailsa granite stones with rotating handles, impact frost spray, and the
// end-of-end pivoting brass micrometer biter caliper.

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  HUD_BOTTOM_TOP,
  SCOREBOARD_TOP_HEIGHT,
  SHEET_DIMENSIONS,
  TEAM_PROFILES,
  distanceToTeePinFt,
  isInsideHouse,
  sheetFeetToCanvas,
} from './sheet-regulation-constants.js';
import { sampleBroomScrubPose } from './pebble-ice-sweeping.js';
import { measureClosestStones } from './granite-collision-solver.js';

export function createRinkSurfaceCache() {
  if (typeof document === 'undefined') return null;

  const icePatternCanvas = document.createElement('canvas');
  icePatternCanvas.width = 128;
  icePatternCanvas.height = 128;
  const pctx = icePatternCanvas.getContext('2d');

  pctx.fillStyle = '#edf6fc';
  pctx.fillRect(0, 0, 128, 128);

  // Subtle longitudinal ice-king keen lines & crisp pebble glints
  pctx.fillStyle = '#e1eff8';
  for (let y = 8; y < 128; y += 16) {
    pctx.fillRect(0, y, 128, 1);
  }

  let seed = 918273;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 36; i += 1) {
    const px = Math.floor(nextRand() * 124) + 2;
    const py = Math.floor(nextRand() * 124) + 2;
    pctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#d3e6f3';
    pctx.fillRect(px, py, 2, 2);
  }

  return { icePatternCanvas };
}

function drawSpruceHallAndSideboards(ctx, camera, matchState) {
  // Clean warm roasted spruce lodge floor
  ctx.fillStyle = '#2b1a10';
  ctx.fillRect(0, SCOREBOARD_TOP_HEIGHT, CANVAS_WIDTH, HUD_BOTTOM_TOP - SCOREBOARD_TOP_HEIGHT);
  ctx.fillStyle = '#331f14';
  ctx.fillRect(0, SCOREBOARD_TOP_HEIGHT + 8, CANVAS_WIDTH, 48);
  ctx.fillRect(0, HUD_BOTTOM_TOP - 56, CANVAS_WIDTH, 48);

  // Warm spruce timber walkway planks
  ctx.strokeStyle = 'rgba(18, 9, 4, 0.52)';
  ctx.lineWidth = 1.5;
  for (let y = SCOREBOARD_TOP_HEIGHT + 14; y < HUD_BOTTOM_TOP; y += 18) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CANVAS_WIDTH, y);
    ctx.stroke();
  }
  for (let x = 40; x < CANVAS_WIDTH; x += 110) {
    ctx.strokeStyle = 'rgba(72, 45, 28, 0.32)';
    ctx.beginPath();
    ctx.moveTo(x, SCOREBOARD_TOP_HEIGHT);
    ctx.lineTo(x, HUD_BOTTOM_TOP);
    ctx.stroke();
  }

  // Sheet outer coordinates in current camera projection
  const topLeft = sheetFeetToCanvas(SHEET_DIMENSIONS.visibleMinXFt, -SHEET_DIMENSIONS.halfWidthFt, camera);
  const botRight = sheetFeetToCanvas(SHEET_DIMENSIONS.visibleMaxXFt, SHEET_DIMENSIONS.halfWidthFt, camera);
  const sheetW = botRight.x - topLeft.x;
  const sheetH = botRight.y - topLeft.y;

  // Cedar arena bumper frame around the ice sheet
  const pad = Math.max(10, camera.scale * 0.46);
  ctx.fillStyle = '#140b06';
  ctx.fillRect(topLeft.x - pad - 4, topLeft.y - pad - 5, sheetW + (pad + 4) * 2, sheetH + (pad + 5) * 2);

  const bumperGrad = ctx.createLinearGradient(0, topLeft.y - pad, 0, botRight.y + pad);
  bumperGrad.addColorStop(0, '#784b2a');
  bumperGrad.addColorStop(0.15, '#59361d');
  bumperGrad.addColorStop(0.85, '#59361d');
  bumperGrad.addColorStop(1, '#784b2a');
  ctx.fillStyle = bumperGrad;
  ctx.fillRect(topLeft.x - pad, topLeft.y - pad, sheetW + pad * 2, sheetH + pad * 2);

  ctx.strokeStyle = '#a87442';
  ctx.lineWidth = 2;
  ctx.strokeRect(topLeft.x - pad + 1, topLeft.y - pad + 1, sheetW + pad * 2 - 2, sheetH + pad * 2 - 2);

  // When in full-sheet or partial-zoom view, draw Timberline lodge benches, stone racks & brass distance plaques
  if (topLeft.y - pad > SCOREBOARD_TOP_HEIGHT + 28) {
    const upperWalkY = SCOREBOARD_TOP_HEIGHT + 12;
    const lowerWalkY = botRight.y + pad + 10;

    // Lodge wall banners along top walkway
    const banners = [
      { x: 54, text: 'TIMBERLINE CURLING HALL · EST. 1924' },
      { x: 455, text: 'AILSA GRANITE · KEEN PEBBLE ICE' },
      { x: 870, text: 'CHAMPIONSHIP EIGHT-END BONSPIEL' },
    ];
    for (const b of banners) {
      ctx.fillStyle = '#163726';
      ctx.strokeStyle = '#c59638';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(b.x, upperWalkY + 2, 330, 26, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f2e6cc';
      ctx.font = '700 11px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.text, b.x + 165, upperWalkY + 19);
    }

    // Spare / unthrown granite stone racks along the lower timber walkway
    const rubyRemaining = Math.max(0, 8 - Math.ceil((matchState.stonesDelivered + (matchState.hammerTeam === 'ruby' ? 0 : 1)) / 2));
    const amberRemaining = Math.max(0, 8 - Math.floor((matchState.stonesDelivered + (matchState.hammerTeam === 'ruby' ? 1 : 0)) / 2));

    drawWalkwayStoneRack(ctx, 74, lowerWalkY + 6, 'ruby', rubyRemaining, 'RUBY STONE RACK');
    drawWalkwayStoneRack(ctx, 430, lowerWalkY + 6, 'amber', amberRemaining, 'AMBER STONE RACK');

    // Decorative spare brooms resting on lodge rack
    drawRestingRackBrooms(ctx, 815, lowerWalkY + 18);
  }

  // Brass distance plaques mounted along the top & bottom cedar bumpers
  const markers = [
    { xFt: -36.5, label: 'HACK' },
    { xFt: -21.0, label: 'HOG · 21 FT' },
    { xFt: -13.0, label: 'FREE GUARD ZONE' },
    { xFt: -6.0, label: '12 FT' },
    { xFt: 0.0, label: 'TEE LINE' },
    { xFt: 6.0, label: 'BACK' },
  ];

  for (const m of markers) {
    const pos = sheetFeetToCanvas(m.xFt, -SHEET_DIMENSIONS.halfWidthFt, camera);
    if (pos.x < 35 || pos.x > CANVAS_WIDTH - 35) continue;
    const w = m.label.length * 6.8 + 14;
    const py = topLeft.y - pad * 0.52;
    if (py > SCOREBOARD_TOP_HEIGHT + 6) {
      ctx.fillStyle = '#24150c';
      ctx.strokeStyle = '#c89b3c';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(pos.x - w / 2, py - 8, w, 15, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f6e7c1';
      ctx.font = '700 9.5px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(m.label, pos.x, py + 3);
    }
  }
}

function drawWalkwayStoneRack(ctx, x, y, team, count, label) {
  const profile = TEAM_PROFILES[team];
  ctx.fillStyle = '#1b1009';
  ctx.strokeStyle = '#6c4426';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, 318, 36, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#d7bfa0';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 10, y + 22);

  for (let i = 0; i < 8; i += 1) {
    const cx = x + 132 + i * 22;
    const cy = y + 18;
    if (i < count) {
      ctx.fillStyle = '#6d7984';
      ctx.beginPath();
      ctx.arc(cx, cy, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = profile.capFill;
      ctx.beginPath();
      ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRestingRackBrooms(ctx, x, y) {
  ctx.save();
  for (let i = 0; i < 2; i += 1) {
    const by = y + i * 11;
    ctx.strokeStyle = '#cfd8e0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, by);
    ctx.lineTo(x + 150, by);
    ctx.stroke();

    ctx.fillStyle = i === 0 ? '#d92b40' : '#eab026';
    ctx.fillRect(x + 146, by - 5, 18, 10);
  }
  ctx.fillStyle = '#bfa68a';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SYNTHETIC BRUSH RACK', x + 176, y + 9);
  ctx.restore();
}

export function drawPebbledSheetAndHouse(ctx, camera, surfaceCache) {
  const topLeft = sheetFeetToCanvas(SHEET_DIMENSIONS.visibleMinXFt, -SHEET_DIMENSIONS.halfWidthFt, camera);
  const botRight = sheetFeetToCanvas(SHEET_DIMENSIONS.visibleMaxXFt, SHEET_DIMENSIONS.halfWidthFt, camera);
  const sheetW = botRight.x - topLeft.x;
  const sheetH = botRight.y - topLeft.y;

  ctx.save();
  ctx.beginPath();
  ctx.rect(topLeft.x, topLeft.y, sheetW, sheetH);
  ctx.clip();

  // Clean glacier-white ice base + subtle edge frost bands (high contrast & crisp lossless PNG compression)
  ctx.fillStyle = '#eef6fc';
  ctx.fillRect(topLeft.x, topLeft.y, sheetW, sheetH);
  ctx.fillStyle = '#e0eef8';
  ctx.fillRect(topLeft.x, topLeft.y, sheetW, Math.round(sheetH * 0.09));
  ctx.fillRect(topLeft.x, botRight.y - Math.round(sheetH * 0.09), sheetW, Math.round(sheetH * 0.09));

  // Subtle tiled pebble texture
  if (surfaceCache && surfaceCache.icePatternCanvas) {
    const pattern = ctx.createPattern(surfaceCache.icePatternCanvas, 'repeat');
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(topLeft.x, topLeft.y + Math.round(sheetH * 0.09), sheetW, Math.round(sheetH * 0.82));
    }
  }

  // Sub-ice Timberline pine crest in the delivery run-up zone
  const crestPos = sheetFeetToCanvas(-28.5, 0, camera);
  const crestR = 3.2 * camera.scale;
  if (crestPos.x + crestR > 0) {
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#184b34';
    ctx.lineWidth = Math.max(2, camera.scale * 0.12);
    ctx.beginPath();
    ctx.arc(crestPos.x, crestPos.y, crestR, 0, Math.PI * 2);
    ctx.stroke();

    // Stylized pine tree silhouette under the ice
    ctx.fillStyle = '#184b34';
    for (let tier = 0; tier < 3; tier += 1) {
      const ty = crestPos.y - crestR * 0.55 + tier * crestR * 0.34;
      const hw = crestR * (0.30 + tier * 0.16);
      ctx.beginPath();
      ctx.moveTo(crestPos.x, ty - crestR * 0.25);
      ctx.lineTo(crestPos.x - hw, ty + crestR * 0.22);
      ctx.lineTo(crestPos.x + hw, ty + crestR * 0.22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.font = `800 ${Math.round(camera.scale * 0.52)}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('TIMBERLINE', crestPos.x, crestPos.y + crestR * 0.78);
    ctx.restore();
  }

  // Subtle Free Guard Zone ice stencil
  const fgzCenter = sheetFeetToCanvas(-13.4, -5.4, camera);
  ctx.save();
  ctx.fillStyle = 'rgba(28, 72, 118, 0.20)';
  ctx.font = `800 ${Math.max(11, Math.round(camera.scale * 0.52))}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('5-ROCK FREE GUARD ZONE', fgzCenter.x, fgzCenter.y);
  ctx.restore();

  // Concentric painted House Rings under translucent pebble ice
  const tee = sheetFeetToCanvas(0, 0, camera);
  const rings = [
    { rFt: SHEET_DIMENSIONS.ring12RadiusFt, fill: '#1c5da8', stroke: '#0f386b' },
    { rFt: SHEET_DIMENSIONS.ring8RadiusFt, fill: '#f2f7fc', stroke: '#9ab4cc' },
    { rFt: SHEET_DIMENSIONS.ring4RadiusFt, fill: '#c22738', stroke: '#7d1420' },
    { rFt: SHEET_DIMENSIONS.buttonRadiusFt, fill: '#ffffff', stroke: '#99b3cc' },
  ];

  ctx.save();
  ctx.globalAlpha = 0.88;
  for (const ring of rings) {
    ctx.fillStyle = ring.fill;
    ctx.strokeStyle = ring.stroke;
    ctx.lineWidth = Math.max(1.5, camera.scale * 0.07);
    ctx.beginPath();
    ctx.arc(tee.x, tee.y, ring.rFt * camera.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Ring foot labels for unmistakable top-down clarity
  ctx.save();
  ctx.font = `800 ${Math.max(10, Math.round(camera.scale * 0.42))}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.80)';
  ctx.fillText('12 FT', tee.x - 5.0 * camera.scale, tee.y - 0.55 * camera.scale);
  ctx.fillStyle = 'rgba(22, 56, 96, 0.72)';
  ctx.fillText('8 FT', tee.x - 3.0 * camera.scale, tee.y - 0.55 * camera.scale);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillText('4 FT', tee.x - 1.25 * camera.scale, tee.y - 0.45 * camera.scale);
  ctx.restore();

  // Center Line, Tee Line, Back Line, Release Line, and bold crimson Far Hog Line
  ctx.strokeStyle = 'rgba(20, 52, 88, 0.68)';
  ctx.lineWidth = Math.max(1.5, camera.scale * 0.07);
  ctx.beginPath();
  ctx.moveTo(topLeft.x, tee.y);
  ctx.lineTo(botRight.x, tee.y);
  ctx.stroke();

  // Tee line
  ctx.beginPath();
  ctx.moveTo(tee.x, topLeft.y);
  ctx.lineTo(tee.x, botRight.y);
  ctx.stroke();

  // Back line (x = +6.0 ft)
  const backX = sheetFeetToCanvas(SHEET_DIMENSIONS.backLineXFt, 0, camera).x;
  ctx.strokeStyle = 'rgba(20, 52, 88, 0.82)';
  ctx.lineWidth = Math.max(2, camera.scale * 0.09);
  ctx.beginPath();
  ctx.moveTo(backX, topLeft.y);
  ctx.lineTo(backX, botRight.y);
  ctx.stroke();

  // Delivery near release line
  const releaseX = sheetFeetToCanvas(SHEET_DIMENSIONS.releaseLineXFt, 0, camera).x;
  ctx.strokeStyle = 'rgba(178, 38, 52, 0.42)';
  ctx.lineWidth = Math.max(2.5, camera.scale * 0.14);
  ctx.beginPath();
  ctx.moveTo(releaseX, topLeft.y);
  ctx.lineTo(releaseX, botRight.y);
  ctx.stroke();

  // Far Hog Line (x = -21.0 ft) — thick regulation crimson stripe
  const hogX = sheetFeetToCanvas(SHEET_DIMENSIONS.farHogLineXFt, 0, camera).x;
  ctx.fillStyle = 'rgba(182, 34, 48, 0.82)';
  const hogW = Math.max(5, camera.scale * 0.28);
  ctx.fillRect(hogX - hogW / 2, topLeft.y, hogW, sheetH);

  // Brass tee pinhole
  ctx.fillStyle = '#182635';
  ctx.beginPath();
  ctx.arc(tee.x, tee.y, Math.max(3, SHEET_DIMENSIONS.pinRadiusFt * camera.scale), 0, Math.PI * 2);
  ctx.fill();

  // Rubber foothold Hacks at both ends
  drawRubberHacks(ctx, SHEET_DIMENSIONS.launchHackXFt, camera);
  drawRubberHacks(ctx, SHEET_DIMENSIONS.farHackXFt, camera);

  // Subtle arena light sheen pools on the open ice
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  for (const lxFt of [-31, -15]) {
    const lp = sheetFeetToCanvas(lxFt, -2.4, camera);
    ctx.beginPath();
    ctx.ellipse(lp.x, lp.y, 4.2 * camera.scale, 1.6 * camera.scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle inner sideboard drop shadow on the ice edges
  const edgeShadowH = Math.max(5, Math.round(camera.scale * 0.24));
  ctx.fillStyle = 'rgba(18, 42, 66, 0.16)';
  ctx.fillRect(topLeft.x, topLeft.y, sheetW, edgeShadowH);

  ctx.restore();
}

function drawRubberHacks(ctx, xFt, camera) {
  for (const side of [-1, 1]) {
    const p = sheetFeetToCanvas(xFt, side * 0.52, camera);
    const w = Math.max(6, camera.scale * 0.34);
    const h = Math.max(8, camera.scale * 0.42);
    ctx.fillStyle = '#252d36';
    ctx.strokeStyle = '#6c7a89';
    ctx.lineWidth = 1;
    ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
    ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
  }
}

function drawAimGuideAndSkipBroom(ctx, camera, matchState) {
  const { phase, aimPreviewPath, sweptPreviewPath, skipRecommendation, playerControls } = matchState;

  // Draw Skip's target broom on the ice during aiming or delivery
  if (skipRecommendation && (phase === 'AIMING' || phase === 'DELIVERING')) {
    const targetPos = sheetFeetToCanvas(skipRecommendation.targetX, skipRecommendation.targetY, camera);
    ctx.save();
    ctx.strokeStyle = 'rgba(234, 172, 34, 0.90)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(targetPos.x, targetPos.y, Math.max(12, camera.scale * 0.56), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crosshair broom head icon
    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(targetPos.x - 3, targetPos.y - 11, 6, 22);
    ctx.fillRect(targetPos.x - 11, targetPos.y - 3, 22, 6);
    ctx.restore();
  }

  if (phase !== 'AIMING' || !aimPreviewPath || aimPreviewPath.points.length < 2) {
    return;
  }

  // Swept range ghost curve (showing extra carry & straighter hold if swept!)
  if (sweptPreviewPath && sweptPreviewPath.points.length > 2) {
    ctx.save();
    ctx.strokeStyle = 'rgba(26, 178, 218, 0.48)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    sweptPreviewPath.points.forEach((pt, idx) => {
      const c = sheetFeetToCanvas(pt.x, pt.y, camera);
      if (idx === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Primary unswept curl trajectory preview
  ctx.save();
  ctx.strokeStyle = playerControls.curlTurnSign > 0 ? 'rgba(204, 38, 58, 0.78)' : 'rgba(30, 108, 198, 0.78)';
  ctx.lineWidth = 3.0;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  aimPreviewPath.points.forEach((pt, idx) => {
    const c = sheetFeetToCanvas(pt.x, pt.y, camera);
    if (idx === 0) ctx.moveTo(c.x, c.y);
    else ctx.lineTo(c.x, c.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  // Predicted resting ghost ring
  const endPos = sheetFeetToCanvas(aimPreviewPath.finalX, aimPreviewPath.finalY, camera);
  ctx.fillStyle = 'rgba(204, 38, 58, 0.20)';
  ctx.strokeStyle = '#c92539';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(endPos.x, endPos.y, SHEET_DIMENSIONS.stoneRadiusFt * camera.scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawThermalSweepTrailAndBrooms(ctx, camera, matchState) {
  const { activeDeliveredStone, sweepState, unsweptBaselineOnLaunch } = matchState;

  // Draw subtle breadcrumb slide track for the active or most recent stone
  if (activeDeliveredStone && activeDeliveredStone.breadcrumbPath.length > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(65, 116, 156, 0.34)';
    ctx.lineWidth = Math.max(4, SHEET_DIMENSIONS.stoneRadiusFt * 1.15 * camera.scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    activeDeliveredStone.breadcrumbPath.forEach((pt, idx) => {
      const p = sheetFeetToCanvas(pt.x, pt.y, camera);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  // When sweeping has occurred on this delivery, draw the unswept dashed reference line
  // so the player & judge see how sweeping visibly bent/held the curl line!
  if (
    sweepState &&
    sweepState.segments.length > 3 &&
    unsweptBaselineOnLaunch &&
    unsweptBaselineOnLaunch.points.length > 2 &&
    (!matchState.lastDeliveredShotMeta || matchState.lastDeliveredShotMeta.weightFraction <= 0.76)
  ) {
    ctx.save();
    ctx.strokeStyle = 'rgba(138, 62, 76, 0.56)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    unsweptBaselineOnLaunch.points.forEach((pt, idx) => {
      const p = sheetFeetToCanvas(pt.x, pt.y, camera);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    const ghostEnd = sheetFeetToCanvas(unsweptBaselineOnLaunch.finalX, unsweptBaselineOnLaunch.finalY, camera);
    if (ghostEnd.x > 80 && ghostEnd.x < CANVAS_WIDTH - 40) {
      ctx.strokeStyle = 'rgba(138, 62, 76, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(ghostEnd.x, ghostEnd.y, SHEET_DIMENSIONS.stoneRadiusFt * 0.85 * camera.scale, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(60, 24, 32, 0.82)';
      ctx.font = '700 10.5px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('UNSWEPT CURL', ghostEnd.x, ghostEnd.y - SHEET_DIMENSIONS.stoneRadiusFt * camera.scale - 6);
    }
    ctx.restore();
  }

  // Luminous Thermal Melt-Pebble Brush Trail Ribbon + chevron bristle marks
  if (sweepState && sweepState.segments.length >= 2) {
    const segs = sweepState.segments;
    const ribbonW = SHEET_DIMENSIONS.stoneRadiusFt * 2.15 * camera.scale;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer aqua thermal melt aura
    ctx.strokeStyle = 'rgba(14, 182, 226, 0.42)';
    ctx.lineWidth = ribbonW * 1.28;
    ctx.beginPath();
    segs.forEach((s, i) => {
      const p = sheetFeetToCanvas(s.x, s.y, camera);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    // Inner bright glazed-ice sheen + amber kinetic warmth
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.72)';
    ctx.lineWidth = ribbonW * 0.74;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.lineWidth = ribbonW * 0.36;
    ctx.stroke();

    // Diagonal broom-scrub chevron marks along the swept track
    ctx.strokeStyle = 'rgba(12, 118, 162, 0.68)';
    ctx.lineWidth = Math.max(1.6, camera.scale * 0.08);
    for (let i = 1; i < segs.length; i += 2) {
      const s = segs[i];
      const p = sheetFeetToCanvas(s.x, s.y, camera);
      const nx = -Math.sin(s.heading);
      const ny = Math.cos(s.heading);
      const tx = Math.cos(s.heading);
      const ty = Math.sin(s.heading);
      const halfSpan = ribbonW * 0.52;
      const zig = (i % 4 === 1 ? 1 : -1) * ribbonW * 0.22;

      ctx.beginPath();
      ctx.moveTo(p.x - nx * halfSpan - tx * zig, p.y - ny * halfSpan - ty * zig);
      ctx.lineTo(p.x + nx * halfSpan + tx * zig, p.y + ny * halfSpan + ty * zig);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Twin curling brooms positioned ahead of the sliding stone
  if (activeDeliveredStone && activeDeliveredStone.inPlay && sweepState) {
    const pose = sampleBroomScrubPose(sweepState, activeDeliveredStone);
    if (pose) {
      drawSingleCurlingBroom(ctx, camera, pose.leadBroom, pose.heading, pose.active, '#f5b828');
      drawSingleCurlingBroom(ctx, camera, pose.secondBroom, pose.heading, pose.active, '#e03448');

      if (pose.active) {
        const stoneCanvas = sheetFeetToCanvas(activeDeliveredStone.x, activeDeliveredStone.y, camera);
        const badgeY = Math.max(SCOREBOARD_TOP_HEIGHT + 28, stoneCanvas.y - camera.scale * 1.45);
        const carryTxt = `+${sweepState.estimatedCarryGainFt.toFixed(1)} ft`;
        const label = `SWEEPING · LINE STRAIGHTENED (${carryTxt})`;

        ctx.save();
        ctx.font = '800 12px "Trebuchet MS", "Segoe UI", sans-serif';
        const bw = ctx.measureText(label).width + 20;
        const bx = Math.max(14, Math.min(CANVAS_WIDTH - bw - 14, stoneCanvas.x - bw * 0.35));

        ctx.fillStyle = 'rgba(12, 34, 52, 0.92)';
        ctx.strokeStyle = '#3ad6ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, badgeY - 13, bw, 24, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#aef0ff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + 10, badgeY - 1);
        ctx.restore();
      }
    }
  }
}

function drawSingleCurlingBroom(ctx, camera, broomFt, heading, isActive, padColor) {
  const head = sheetFeetToCanvas(broomFt.x, broomFt.y, camera);
  const shaftLen = camera.scale * 2.15;
  const shaftAngle = heading + broomFt.shaftSide * 1.18;
  const handleEndX = head.x + Math.cos(shaftAngle) * shaftLen;
  const handleEndY = head.y + Math.sin(shaftAngle) * shaftLen;

  ctx.save();
  // Active ice-spray glints around scrubbing pad
  if (isActive) {
    ctx.fillStyle = 'rgba(120, 232, 255, 0.78)';
    for (let k = -1; k <= 1; k += 1) {
      ctx.beginPath();
      ctx.arc(head.x - Math.cos(heading) * 5 + k * 6, head.y + k * 7, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Carbon-fiber broom shaft
  ctx.strokeStyle = 'rgba(16, 26, 36, 0.35)';
  ctx.lineWidth = Math.max(4, camera.scale * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(head.x + 2, head.y + 3);
  ctx.lineTo(handleEndX + 2, handleEndY + 3);
  ctx.stroke();

  ctx.strokeStyle = '#1f2d3a';
  ctx.lineWidth = Math.max(3.2, camera.scale * 0.13);
  ctx.beginPath();
  ctx.moveTo(head.x, head.y);
  ctx.lineTo(handleEndX, handleEndY);
  ctx.stroke();

  // Grip wrap
  ctx.strokeStyle = padColor;
  ctx.lineWidth = Math.max(3.6, camera.scale * 0.15);
  ctx.beginPath();
  ctx.moveTo(handleEndX, handleEndY);
  ctx.lineTo(
    handleEndX - Math.cos(shaftAngle) * shaftLen * 0.28,
    handleEndY - Math.sin(shaftAngle) * shaftLen * 0.28
  );
  ctx.stroke();

  // Brush head perpendicular to stone travel
  ctx.translate(head.x, head.y);
  ctx.rotate(heading + Math.PI / 2);
  const padW = Math.max(16, camera.scale * 0.88);
  const padH = Math.max(6, camera.scale * 0.28);

  ctx.fillStyle = '#141d26';
  ctx.beginPath();
  ctx.roundRect(-padW / 2 - 1.5, -padH / 2 - 1.5, padW + 3, padH + 3, 3);
  ctx.fill();

  ctx.fillStyle = padColor;
  ctx.beginPath();
  ctx.roundRect(-padW / 2, -padH / 2, padW, padH, 2.5);
  ctx.fill();
  ctx.restore();
}

export function drawGraniteStoneOnIce(ctx, camera, stone, isClosestShotStone = false) {
  if (!stone.inPlay) return;
  const pos = sheetFeetToCanvas(stone.x, stone.y, camera);
  const r = Math.max(10, SHEET_DIMENSIONS.stoneRadiusFt * camera.scale);
  const profile = TEAM_PROFILES[stone.team] || TEAM_PROFILES.ruby;

  ctx.save();

  // Highlight ring for #1 closest shot stone in the house
  if (isClosestShotStone) {
    ctx.strokeStyle = '#f5be36';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r + 5.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Contact drop shadow on ice
  ctx.fillStyle = 'rgba(14, 32, 52, 0.34)';
  ctx.beginPath();
  ctx.arc(pos.x + r * 0.12, pos.y + r * 0.16, r * 1.02, 0, Math.PI * 2);
  ctx.fill();

  // Brushed light-grey granite striking band (outer rim)
  ctx.fillStyle = '#9aa7b4';
  ctx.strokeStyle = '#2d3742';
  ctx.lineWidth = Math.max(1.5, r * 0.09);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Polished dark Ailsa granite shoulder bevel
  const bodyGrad = ctx.createRadialGradient(
    pos.x - r * 0.25,
    pos.y - r * 0.25,
    r * 0.1,
    pos.x,
    pos.y,
    r * 0.88
  );
  bodyGrad.addColorStop(0, '#7c8996');
  bodyGrad.addColorStop(0.75, '#54606c');
  bodyGrad.addColorStop(1, '#3b4550');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 0.84, 0, Math.PI * 2);
  ctx.fill();

  // Team-colored inner cap (Ruby / Amber)
  const capGrad = ctx.createRadialGradient(
    pos.x - r * 0.18,
    pos.y - r * 0.18,
    r * 0.05,
    pos.x,
    pos.y,
    r * 0.58
  );
  capGrad.addColorStop(0, profile.capHighlight);
  capGrad.addColorStop(0.7, profile.capFill);
  capGrad.addColorStop(1, profile.capShadow);
  ctx.fillStyle = capGrad;
  ctx.strokeStyle = '#1b242d';
  ctx.lineWidth = Math.max(1.2, r * 0.06);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 0.58, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rotating curling handle + directional neck
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(stone.angle);

  ctx.fillStyle = '#1a222b';
  ctx.beginPath();
  ctx.roundRect(-r * 0.42, -r * 0.17, r * 0.84, r * 0.34, r * 0.14);
  ctx.fill();

  ctx.fillStyle = profile.handleFill;
  ctx.beginPath();
  ctx.roundRect(-r * 0.36, -r * 0.12, r * 0.72, r * 0.24, r * 0.10);
  ctx.fill();

  // Front goose-neck tip of handle showing exact stone orientation
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(r * 0.24, 0, Math.max(1.8, r * 0.09), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle spin arc when stone is actively sliding and rotating
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed > 0.4 && Math.abs(stone.omega) > 0.15) {
    const cw = stone.omega > 0;
    ctx.strokeStyle = 'rgba(255, 248, 210, 0.90)';
    ctx.lineWidth = Math.max(1.8, r * 0.10);
    ctx.beginPath();
    if (cw) {
      ctx.arc(pos.x, pos.y, r + 4, -0.9, 0.7, false);
    } else {
      ctx.arc(pos.x, pos.y, r + 4, 0.9, -0.7, true);
    }
    ctx.stroke();
  }

  ctx.restore();
}

export function drawCollisionVectorsAndSpray(ctx, camera, impactEffects) {
  if (!impactEffects || impactEffects.length === 0) return;

  let primaryImpact = impactEffects[0];
  for (const fx of impactEffects) {
    if (fx.impactSpeedFtS > primaryImpact.impactSpeedFtS) {
      primaryImpact = fx;
    }
  }

  for (const fx of impactEffects) {
    const progress = Math.min(1, fx.ageSec / fx.durationSec);
    const alpha = 1 - progress;
    const contact = sheetFeetToCanvas(fx.contactX, fx.contactY, camera);

    ctx.save();
    // Crisp granite shockwave ring
    const ringRadius = (0.45 + progress * 2.35) * camera.scale;
    ctx.strokeStyle = `rgba(255, 236, 168, ${(alpha * 0.92).toFixed(3)})`;
    ctx.lineWidth = Math.max(2, (1 - progress) * 4.5);
    ctx.beginPath();
    ctx.arc(contact.x, contact.y, ringRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Ice-frost crystal spray bursts
    for (const shard of fx.shards) {
      const sx = fx.contactX + shard.vx * fx.ageSec * 0.55;
      const sy = fx.contactY + shard.vy * fx.ageSec * 0.55;
      const sp = sheetFeetToCanvas(sx, sy, camera);
      ctx.fillStyle = `rgba(235, 250, 255, ${(alpha * 0.95).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(2, shard.size * (1 - progress * 0.5)), 0, Math.PI * 2);
      ctx.fill();
    }

    // Angular momentum / deflection vector arrows
    if (progress < 0.88) {
      const vecAlpha = Math.min(1, (0.88 - progress) * 1.6);
      const showTag = fx === primaryImpact;
      if (fx.postASpeed > 1.2) {
        drawDeflectionArrow(
          ctx,
          camera,
          fx.contactX,
          fx.contactY,
          fx.postAHeading,
          Math.min(3.4, 1.2 + fx.postASpeed * 0.11),
          `rgba(255, 206, 72, ${vecAlpha.toFixed(3)})`,
          showTag ? 'SHOOTER ROLL' : ''
        );
      }
      if (fx.postBSpeed > 1.2) {
        drawDeflectionArrow(
          ctx,
          camera,
          fx.contactX,
          fx.contactY,
          fx.postBHeading,
          Math.min(4.0, 1.4 + fx.postBSpeed * 0.12),
          `rgba(96, 230, 255, ${vecAlpha.toFixed(3)})`,
          showTag ? 'TAKEOUT EJECT' : ''
        );
      }
    }

    // Impact speed callout badge on the primary collision only so multiple hits never overlap!
    if (fx === primaryImpact && progress < 0.78 && fx.impactSpeedFtS > 5.0) {
      const eqMs = (fx.impactSpeedFtS * 0.135).toFixed(2);
      const text = `DOUBLE-TAKEOUT IMPACT · ${eqMs} m/s`;
      ctx.font = '800 12px "DejaVu Sans", "Trebuchet MS", sans-serif';
      const tw = ctx.measureText(text).width + 18;
      const bx = Math.max(16, Math.min(CANVAS_WIDTH - tw - 16, contact.x - tw / 2));
      const by = Math.max(SCOREBOARD_TOP_HEIGHT + 24, contact.y - ringRadius - 24);

      ctx.fillStyle = 'rgba(22, 14, 10, 0.94)';
      ctx.strokeStyle = '#f8c446';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by - 12, tw, 24, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffe9a8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + tw / 2, by);
    }

    ctx.restore();
  }
}

function drawDeflectionArrow(ctx, camera, startXFt, startYFt, heading, lengthFt, color, tagText) {
  const p0 = sheetFeetToCanvas(startXFt, startYFt, camera);
  const p1 = sheetFeetToCanvas(
    startXFt + Math.cos(heading) * lengthFt,
    startYFt + Math.sin(heading) * lengthFt,
    camera
  );

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.stroke();

  const headLen = 11;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p1.x - headLen * Math.cos(heading - 0.45), p1.y - headLen * Math.sin(heading - 0.45));
  ctx.lineTo(p1.x - headLen * Math.cos(heading + 0.45), p1.y - headLen * Math.sin(heading + 0.45));
  ctx.closePath();
  ctx.fill();

  if (camera.zoomProgress > 0.35 && tagText) {
    ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#0f1c29';
    ctx.fillText(tagText, p1.x + 7, p1.y + 4);
    ctx.fillStyle = color;
    ctx.fillText(tagText, p1.x + 6, p1.y + 3);
  }
  ctx.restore();
}

export function drawBrassBiterCaliper(ctx, camera, matchState) {
  const { endSummary, caliperAngleRad } = matchState;
  if (!endSummary) return;

  const tee = sheetFeetToCanvas(0, 0, camera);
  const measureRadiusFt = endSummary.oppositionClosestCenterFt
    ? Math.min(SHEET_DIMENSIONS.ring12RadiusFt + 0.4, endSummary.oppositionClosestCenterFt)
    : SHEET_DIMENSIONS.ring8RadiusFt;
  const pixelRadius = measureRadiusFt * camera.scale;

  ctx.save();
  // Translucent golden measurement sweep sector
  ctx.fillStyle = 'rgba(242, 192, 62, 0.16)';
  ctx.beginPath();
  ctx.moveTo(tee.x, tee.y);
  ctx.arc(tee.x, tee.y, pixelRadius, caliperAngleRad - 0.55, caliperAngleRad, false);
  ctx.closePath();
  ctx.fill();

  // Dashed opposition cut-off circle
  ctx.strokeStyle = 'rgba(244, 196, 68, 0.88)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(tee.x, tee.y, pixelRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Brass micrometer caliper arm pivoted on the Tee pinhole
  const beamLen = (SHEET_DIMENSIONS.ring12RadiusFt + 0.35) * camera.scale;
  const tipX = tee.x + Math.cos(caliperAngleRad) * beamLen;
  const tipY = tee.y + Math.sin(caliperAngleRad) * beamLen;

  ctx.strokeStyle = '#593b08';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tee.x, tee.y);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  ctx.strokeStyle = '#e6b84c';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(tee.x, tee.y);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Vernier dial head at the measured stone cutoff radius
  const dialX = tee.x + Math.cos(caliperAngleRad) * pixelRadius;
  const dialY = tee.y + Math.sin(caliperAngleRad) * pixelRadius;
  ctx.fillStyle = '#fff5d6';
  ctx.strokeStyle = '#8c6014';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(dialX, dialY, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Center brass pivot turret
  ctx.fillStyle = '#d9a432';
  ctx.strokeStyle = '#3d2805';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(tee.x, tee.y, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Numbered distance tags on top ranked stones in the house
  endSummary.rankedHouseStones.slice(0, 4).forEach((entry, idx) => {
    const sp = sheetFeetToCanvas(entry.x, entry.y, camera);
    const isScoring = idx < endSummary.points;
    const tag = isScoring
      ? `#${idx + 1} ${entry.team.toUpperCase()} · ${entry.edgeGapToPinFt.toFixed(2)} ft`
      : `OUT · ${entry.edgeGapToPinFt.toFixed(2)} ft`;

    ctx.font = '800 11.5px "Trebuchet MS", sans-serif';
    const tw = ctx.measureText(tag).width + 14;
    const by = sp.y - SHEET_DIMENSIONS.stoneRadiusFt * camera.scale - 18;

    ctx.fillStyle = isScoring ? 'rgba(18, 52, 34, 0.94)' : 'rgba(28, 34, 42, 0.88)';
    ctx.strokeStyle = isScoring ? '#f5c547' : '#8596a6';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(sp.x - tw / 2, by - 10, tw, 20, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isScoring ? '#fff3c4' : '#d5e0ea';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, sp.x, by);
  });

  ctx.restore();
}

export function renderCurlingHallScene(ctx, matchState, surfaceCache) {
  const camera = matchState.camera;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, SCOREBOARD_TOP_HEIGHT, CANVAS_WIDTH, HUD_BOTTOM_TOP - SCOREBOARD_TOP_HEIGHT);
  ctx.clip();

  drawSpruceHallAndSideboards(ctx, camera, matchState);
  drawPebbledSheetAndHouse(ctx, camera, surfaceCache);
  drawAimGuideAndSkipBroom(ctx, camera, matchState);
  drawThermalSweepTrailAndBrooms(ctx, camera, matchState);

  const rankedInHouse = measureClosestStones(matchState.stones);
  const closestId = rankedInHouse.length > 0 ? rankedInHouse[0].id : null;

  for (const stone of matchState.stones) {
    drawGraniteStoneOnIce(ctx, camera, stone, stone.id === closestId);
  }

  // Live shot-stone distance badge when zoomed into the house during action
  if (rankedInHouse.length > 0 && matchState.phase !== 'END_MEASURE' && camera.zoomProgress > 0.35) {
    const leader = rankedInHouse[0];
    const lp = sheetFeetToCanvas(leader.x, leader.y, camera);
    const rPx = SHEET_DIMENSIONS.stoneRadiusFt * camera.scale;
    const txt = `SHOT STONE (${leader.team.toUpperCase()}): ${leader.edgeGapToPinFt.toFixed(2)} ft`;

    ctx.save();
    ctx.font = '800 11.5px "Trebuchet MS", sans-serif';
    const w = ctx.measureText(txt).width + 16;
    const bx = Math.max(18, Math.min(CANVAS_WIDTH - w - 18, lp.x - w / 2));
    const by = Math.min(HUD_BOTTOM_TOP - 22, lp.y + rPx + 18);

    ctx.fillStyle = 'rgba(16, 38, 28, 0.92)';
    ctx.strokeStyle = '#f5be36';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(bx, by - 11, w, 22, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff2c2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, bx + w / 2, by);
    ctx.restore();
  }

  drawCollisionVectorsAndSpray(ctx, camera, matchState.impactEffects);

  if (matchState.phase === 'END_MEASURE') {
    drawBrassBiterCaliper(ctx, camera, matchState);
  }

  // Status banner toast (e.g. FGZ violation or Skip tactical callout)
  if (matchState.bannerMessage && matchState.bannerTimerSec > 0 && matchState.phase !== 'END_MEASURE') {
    ctx.save();
    ctx.font = '800 13px "Trebuchet MS", "Segoe UI", sans-serif';
    const bw = ctx.measureText(matchState.bannerMessage).width + 28;
    const bx = (CANVAS_WIDTH - bw) / 2;
    const by = SCOREBOARD_TOP_HEIGHT + 12;

    ctx.fillStyle = 'rgba(20, 14, 10, 0.90)';
    ctx.strokeStyle = '#dfb045';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 26, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#faecc8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(matchState.bannerMessage, CANVAS_WIDTH / 2, by + 13.5);
    ctx.restore();
  }

  ctx.restore();
}
