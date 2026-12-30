// Traditional Curling Club Hang-Board Scoreboard & Diegetic Canvas HUD:
// Renders the spruce-and-pine-felt 8-end scoreboard (END, HAMMER badge, end-by-end plaques,
// total score, stone pips), bottom shot-control deck (Weight gauge matching shot played,
// Curl turn toggle, Thermal sweep meter, House Zoom button), and End/Final overlays.

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  HUD_BOTTOM_HEIGHT,
  HUD_BOTTOM_TOP,
  SCOREBOARD_TOP_HEIGHT,
  SHEET_DIMENSIONS,
  TEAM_PROFILES,
  WEIGHT_PRESETS,
  describeWeightZone,
} from './sheet-regulation-constants.js';
import { velocityForWeightFraction } from './stone-curl-physics.js';
import { evaluateEndStrategyPlan } from './tactical-skip-ai.js';

export const HUD_HIT_RECTS = Object.freeze({
  weightBar: { x: 22, y: HUD_BOTTOM_TOP + 44, w: 424, h: 25 },
  curlToggle: { x: 462, y: HUD_BOTTOM_TOP + 14, w: 186, h: 76 },
  sweepButton: { x: 662, y: HUD_BOTTOM_TOP + 14, w: 294, h: 76 },
  zoomButton: { x: 970, y: HUD_BOTTOM_TOP + 14, w: 136, h: 35 },
  skipSnapButton: { x: 970, y: HUD_BOTTOM_TOP + 55, w: 136, h: 35 },
  actionButton: { x: 1116, y: HUD_BOTTOM_TOP + 14, w: 146, h: 76 },
  endOverlayNext: { x: 758, y: 552, w: 240, h: 48 },
  endOverlayReset: { x: 1012, y: 552, w: 196, h: 48 },
});

function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

export function hitTestHudControls(canvasX, canvasY, phase) {
  if (phase === 'END_MEASURE' || phase === 'MATCH_OVER') {
    if (pointInRect(canvasX, canvasY, HUD_HIT_RECTS.endOverlayNext)) return { control: 'next-end' };
    if (pointInRect(canvasX, canvasY, HUD_HIT_RECTS.endOverlayReset)) return { control: 'restart' };
  }

  if (pointInRect(canvasX, canvasY, HUD_HIT_RECTS.weightBar)) {
    const ratio = (canvasX - HUD_HIT_RECTS.weightBar.x) / HUD_HIT_RECTS.weightBar.w;
    return { control: 'weight', value: Math.max(0.15, Math.min(0.99, ratio)) };
  }
  if (pointInRect(canvasX, canvasY, HUD_HIT_RECTS.curlToggle)) return { control: 'curl-toggle' };
  if (pointInRect(canvasX, canvasY, HUD_HIT_RECTS.sweepButton)) return { control: 'sweep-hold' };
  if (pointInRect(canvasX, canvasY, HUD_HIT_RECTS.zoomButton)) return { control: 'zoom-toggle' };
  if (pointInRect(canvasX, canvasY, HUD_HIT_RECTS.skipSnapButton)) return { control: 'skip-snap' };
  if (pointInRect(canvasX, canvasY, HUD_HIT_RECTS.actionButton)) return { control: 'primary-action' };
  return null;
}

export function renderClubHangScoreboard(ctx, matchState) {
  // Spruce header beam
  ctx.fillStyle = '#22140b';
  ctx.fillRect(0, 0, CANVAS_WIDTH, SCOREBOARD_TOP_HEIGHT);

  ctx.strokeStyle = '#c89a38';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, SCOREBOARD_TOP_HEIGHT - 1);
  ctx.lineTo(CANVAS_WIDTH, SCOREBOARD_TOP_HEIGHT - 1);
  ctx.stroke();

  // Left Club Plaque: END, STONE #, & FREE GUARD ZONE STATUS
  ctx.fillStyle = '#113323';
  ctx.strokeStyle = '#c89a38';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(14, 10, 322, SCOREBOARD_TOP_HEIGHT - 20, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e5c16c';
  ctx.font = '800 11.5px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TIMBERLINE CURLING CLUB', 26, 28);

  ctx.fillStyle = '#fff9ea';
  ctx.font = '900 24px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillText(`END ${matchState.currentEnd} OF ${matchState.totalEnds}`, 26, 57);

  const stoneNum = Math.min(16, matchState.stonesDelivered + 1);
  const fgzActive = matchState.stonesDelivered < SHEET_DIMENSIONS.freeGuardRocksCount;
  ctx.fillStyle = fgzActive ? '#ffd666' : '#a9d8c0';
  ctx.font = '700 11.5px "Trebuchet MS", sans-serif';
  ctx.fillText(
    matchState.phase === 'END_MEASURE'
      ? 'END COMPLETE · CALIPER MEASURE'
      : `STONE ${stoneNum} OF 16 · ${fgzActive ? '5-ROCK FGZ ACTIVE' : 'TAKEOUTS OPEN'}`,
    26,
    78
  );

  // Active throwing team or measure status badge on top-right of left plaque
  const isMeasuring = matchState.phase === 'END_MEASURE' || matchState.phase === 'MATCH_OVER';
  const throwingProfile = TEAM_PROFILES[matchState.currentTurnTeam];
  ctx.fillStyle = isMeasuring ? '#1f6f46' : throwingProfile.capFill;
  ctx.beginPath();
  ctx.roundRect(214, 36, 110, 24, 5);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(isMeasuring ? 'HOUSE MEASURE' : `${throwingProfile.name} THROW`, 269, 52);

  // Right Traditional End-by-End Hang-Board Scoreboard
  const boardX = 348;
  const boardW = CANVAS_WIDTH - boardX - 14;
  ctx.fillStyle = '#103020';
  ctx.strokeStyle = '#c89a38';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(boardX, 10, boardW, SCOREBOARD_TOP_HEIGHT - 20, 8);
  ctx.fill();
  ctx.stroke();

  const colTeamX = boardX + 14;
  const colHammerX = boardX + 204;
  const colEndsStartX = boardX + 314;
  const endColW = 58;
  const colScoreX = boardX + boardW - 102;

  // Column headers
  ctx.fillStyle = '#d7be82';
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('RINK / SKIP', colTeamX, 26);
  ctx.textAlign = 'center';
  ctx.fillText('HAMMER', colHammerX + 44, 26);
  for (let e = 1; e <= 8; e += 1) {
    const cx = colEndsStartX + (e - 1) * endColW + 21;
    ctx.fillStyle = e === matchState.currentEnd ? '#ffe07d' : '#cfe2d6';
    ctx.fillText(String(e), cx, 26);
  }
  ctx.fillStyle = '#ffe07d';
  ctx.fillText('SCORE', colScoreX + 44, 26);

  // Two team rows
  const teams = ['ruby', 'amber'];
  teams.forEach((teamKey, rowIdx) => {
    const profile = TEAM_PROFILES[teamKey];
    const rowY = rowIdx === 0 ? 33 : 66;
    const hasHammer = matchState.hammerTeam === teamKey;
    const totalScore = matchState.scores[teamKey];

    // Mini granite stone icon
    ctx.fillStyle = '#8b99a6';
    ctx.beginPath();
    ctx.arc(colTeamX + 12, rowY + 14, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = profile.capFill;
    ctx.beginPath();
    ctx.arc(colTeamX + 12, rowY + 14, 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff9ec';
    ctx.font = '800 14px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${profile.name} (${profile.roleLabel})`, colTeamX + 28, rowY + 19);

    // Golden HAMMER badge
    if (hasHammer) {
      ctx.fillStyle = '#f0b82d';
      ctx.strokeStyle = '#fff2bd';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(colHammerX, rowY + 3, 88, 23, 5);
      ctx.fill();
      ctx.stroke();

      // Hammer head + handle glyph
      ctx.fillStyle = '#241608';
      ctx.fillRect(colHammerX + 9, rowY + 8, 11, 6);
      ctx.fillRect(colHammerX + 13, rowY + 14, 3, 8);

      ctx.font = '900 11.5px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('HAMMER', colHammerX + 25, rowY + 18.5);
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.font = '700 11px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('—', colHammerX + 44, rowY + 18);
    }

    // End-by-end hang plaques (1..8)
    for (let e = 1; e <= 8; e += 1) {
      const px = colEndsStartX + (e - 1) * endColW + 2;
      const recorded = matchState.endHistory[e - 1];
      const isCurrent = e === matchState.currentEnd && !recorded;

      ctx.fillStyle = recorded ? '#f5ecda' : isCurrent ? 'rgba(245, 188, 56, 0.18)' : 'rgba(8, 24, 16, 0.55)';
      ctx.strokeStyle = isCurrent ? '#f2bd39' : 'rgba(200, 154, 56, 0.45)';
      ctx.lineWidth = isCurrent ? 1.8 : 1;
      ctx.beginPath();
      ctx.roundRect(px, rowY + 2, 38, 24, 4);
      ctx.fill();
      ctx.stroke();

      // Hang-board nail hole
      ctx.fillStyle = recorded ? '#5b4629' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(px + 19, rowY + 5.5, 1.4, 0, Math.PI * 2);
      ctx.fill();

      if (recorded) {
        const val = recorded[teamKey];
        ctx.fillStyle = val > 0 ? (teamKey === 'ruby' ? '#b0182b' : '#9c6200') : '#38453d';
        ctx.font = '900 14.5px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(val), px + 19, rowY + 21);
      } else if (isCurrent) {
        ctx.fillStyle = '#ffd970';
        ctx.font = '800 12px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('•', px + 19, rowY + 20);
      }
    }

    // Total Score Plaque
    ctx.fillStyle = '#f8f0df';
    ctx.strokeStyle = '#d9a63a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(colScoreX + 8, rowY + 1, 72, 26, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = teamKey === 'ruby' ? '#b81c30' : '#9c6204';
    ctx.font = '900 20px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(totalScore), colScoreX + 44, rowY + 21);
  });
}

export function renderShotAndSweepHud(ctx, matchState) {
  // Bottom spruce & brass control deck
  ctx.fillStyle = '#180f09';
  ctx.fillRect(0, HUD_BOTTOM_TOP, CANVAS_WIDTH, HUD_BOTTOM_HEIGHT);

  ctx.strokeStyle = '#c89a38';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, HUD_BOTTOM_TOP + 1);
  ctx.lineTo(CANVAS_WIDTH, HUD_BOTTOM_TOP + 1);
  ctx.stroke();

  const { playerControls, sweepState, phase, lastDeliveredShotMeta } = matchState;
  const activeWeight =
    phase === 'DELIVERING' && lastDeliveredShotMeta
      ? lastDeliveredShotMeta.weightFraction
      : playerControls.weightFraction;
  const activeTurn =
    phase === 'DELIVERING' && lastDeliveredShotMeta
      ? lastDeliveredShotMeta.curlTurnSign
      : playerControls.curlTurnSign;

  const zone = describeWeightZone(activeWeight);
  const pct = Math.round(activeWeight * 100);
  const eqVelMs = (velocityForWeightFraction(activeWeight) * 0.132).toFixed(2);

  // 1. Weight Gauge Panel
  ctx.fillStyle = '#17261f';
  ctx.strokeStyle = '#6c8c7a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(14, HUD_BOTTOM_TOP + 10, 440, 84, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f6ecd4';
  ctx.font = '800 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  const weightHeader =
    phase === 'DELIVERING'
      ? `SHOT PLAYED: ${pct}% ${zone.label} (${eqVelMs} m/s)`
      : `WEIGHT [←/→]: ${pct}% · ${zone.label} (${eqVelMs} m/s)`;
  ctx.fillText(weightHeader, 24, HUD_BOTTOM_TOP + 26);

  // Segmented weight bar
  const wb = HUD_HIT_RECTS.weightBar;
  const segments = [
    { start: 0.0, end: 0.46, color: '#2b6cb0', name: 'GUARD' },
    { start: 0.46, end: 0.67, color: '#2b8a58', name: 'DRAW' },
    { start: 0.67, end: 0.79, color: '#b8861b', name: 'HACK' },
    { start: 0.79, end: 0.92, color: '#cc5822', name: 'CONTROL' },
    { start: 0.92, end: 1.0, color: '#b82538', name: 'PEEL' },
  ];

  for (const seg of segments) {
    const sx = wb.x + seg.start * wb.w;
    const sw = (seg.end - seg.start) * wb.w;
    ctx.fillStyle = seg.color;
    ctx.fillRect(sx + 1, wb.y, sw - 2, wb.h);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = '800 9.5px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(seg.name, sx + sw / 2, wb.y + 16.5);
  }
  ctx.strokeStyle = '#e5c16c';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(wb.x, wb.y, wb.w, wb.h);

  // Brass weight pointer needle
  const markerX = wb.x + Math.max(0.02, Math.min(0.98, activeWeight)) * wb.w;
  ctx.fillStyle = '#fff6cf';
  ctx.strokeStyle = '#1d1208';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(markerX, wb.y - 3);
  ctx.lineTo(markerX - 6, wb.y - 11);
  ctx.lineTo(markerX + 6, wb.y - 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillRect(markerX - 2, wb.y - 1, 4, wb.h + 2);

  ctx.fillStyle = '#b9d4c6';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MOUSE: AIM ON ICE · CLICK BAR OR ←/→ WEIGHT', 24, HUD_BOTTOM_TOP + 85);

  // 2. Curl Handle Selector Panel
  const cb = HUD_HIT_RECTS.curlToggle;
  ctx.fillStyle = '#17262e';
  ctx.strokeStyle = activeTurn > 0 ? '#e35b6d' : '#5bb6f5';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(cb.x, cb.y, cb.w, cb.h, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#d9ecf7';
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('HANDLE CURL [Q / E]', cb.x + 12, cb.y + 21);

  ctx.fillStyle = activeTurn > 0 ? '#ff8a98' : '#85d0ff';
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.fillText(activeTurn > 0 ? 'IN-TURN CW ↻' : 'OUT-TURN CCW ↺', cb.x + 12, cb.y + 45);

  ctx.fillStyle = '#a6c2d4';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.fillText(activeTurn > 0 ? 'Curls right (+Y) to rings' : 'Curls left (-Y) to rings', cb.x + 12, cb.y + 65);

  // 3. Thermal Broom Sweeping Meter
  const sb = HUD_HIT_RECTS.sweepButton;
  const filmPct = sweepState ? Math.round(sweepState.thermalFilm * 100) : 0;
  const isScrubbing = Boolean(sweepState && sweepState.active);

  ctx.fillStyle = isScrubbing ? '#0d3748' : '#1b242c';
  ctx.strokeStyle = isScrubbing ? '#3ce0ff' : '#6f8799';
  ctx.lineWidth = isScrubbing ? 2.4 : 1.5;
  ctx.beginPath();
  ctx.roundRect(sb.x, sb.y, sb.w, sb.h, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isScrubbing ? '#9ef2ff' : '#e4eef5';
  ctx.font = '900 11.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    isScrubbing ? 'SWEEPING ACTIVE! [SPACE / W]' : 'BROOM SWEEP [HOLD SPACE]',
    sb.x + 12,
    sb.y + 21
  );

  // Thermal gauge bar
  const gx = sb.x + 12;
  const gy = sb.y + 30;
  const gw = sb.w - 24;
  ctx.fillStyle = '#0d151c';
  ctx.fillRect(gx, gy, gw, 16);

  if (filmPct > 0) {
    ctx.fillStyle = '#3ad8f7';
    ctx.fillRect(gx, gy, (gw * filmPct) / 100, 16);
    if (filmPct > 60) {
      ctx.fillStyle = '#ffd452';
      const hotW = ((filmPct - 60) / 40) * gw * 0.4;
      ctx.fillRect(gx + (gw * filmPct) / 100 - hotW, gy, hotW, 16);
    }
  }
  ctx.strokeStyle = '#55768c';
  ctx.lineWidth = 1;
  ctx.strokeRect(gx, gy, gw, 16);

  const dragCut = Math.round((sweepState ? sweepState.thermalFilm * 24 : 0));
  const carryGain = sweepState ? sweepState.estimatedCarryGainFt.toFixed(1) : '0.0';
  ctx.fillStyle = '#c8e4f4';
  ctx.font = '700 10.5px "Trebuchet MS", sans-serif';
  ctx.fillText(`HEAT ${filmPct}% · DRAG -${dragCut}% · +${carryGain} ft`, gx, sb.y + 64);

  // 4. Camera Zoom & Skip Tactical Snap Buttons
  const zb = HUD_HIT_RECTS.zoomButton;
  const zoomed = matchState.cameraTargetZoom > 0.5;
  ctx.fillStyle = zoomed ? '#3b2c0d' : '#24201c';
  ctx.strokeStyle = zoomed ? '#f5be36' : '#8a7c68';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(zb.x, zb.y, zb.w, zb.h, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = zoomed ? '#ffe596' : '#e6dccb';
  ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(zoomed ? 'ZOOM: HOUSE [Z]' : 'ZOOM: SHEET [Z]', zb.x + zb.w / 2, zb.y + 22);

  const tb = HUD_HIT_RECTS.skipSnapButton;
  ctx.fillStyle = '#1b2e24';
  ctx.strokeStyle = '#6da888';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(tb.x, tb.y, tb.w, tb.h, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#d4f2e2';
  ctx.fillText('SKIP BROOM [T]', tb.x + tb.w / 2, tb.y + 22);

  // 5. Primary Action Button (Deliver / Next End)
  const ab = HUD_HIT_RECTS.actionButton;
  const canDeliver = phase === 'AIMING' && matchState.currentTurnTeam === 'ruby';
  ctx.fillStyle = canDeliver ? '#b82235' : phase === 'END_MEASURE' ? '#1e6e43' : '#2f3842';
  ctx.strokeStyle = '#f4c762';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(ab.x, ab.y, ab.w, ab.h, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 14.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  if (canDeliver) {
    ctx.fillText('DELIVER', ab.x + ab.w / 2, ab.y + 31);
    ctx.font = '700 11px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#ffe3e7';
    ctx.fillText('[SPACE / CLICK]', ab.x + ab.w / 2, ab.y + 51);
  } else if (phase === 'DELIVERING') {
    ctx.fillText(matchState.currentTurnTeam === 'ruby' ? 'HOLD SPACE' : 'AI SKIP', ab.x + ab.w / 2, ab.y + 31);
    ctx.font = '700 11px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#cfe2f2';
    ctx.fillText(matchState.currentTurnTeam === 'ruby' ? 'TO SWEEP' : 'IN FLIGHT', ab.x + ab.w / 2, ab.y + 51);
  } else {
    ctx.fillText('CONTINUE', ab.x + ab.w / 2, ab.y + 31);
    ctx.font = '700 11px "Trebuchet MS", sans-serif';
    ctx.fillText('[SPACE]', ab.x + ab.w / 2, ab.y + 51);
  }
}

export function renderEndMeasureOverlay(ctx, matchState) {
  const summary = matchState.endSummary;
  if (!summary) return;

  // Positioned cleanly on the right side of the hall so the zoomed House & Brass Caliper on the left stay 100% visible!
  const cardX = 736;
  const cardY = 132;
  const cardW = 524;
  const cardH = 492;

  ctx.save();
  ctx.fillStyle = 'rgba(18, 12, 8, 0.93)';
  ctx.strokeStyle = '#dfb045';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 12);
  ctx.fill();
  ctx.stroke();

  // Inner pine-green header banner
  ctx.fillStyle = '#123826';
  ctx.beginPath();
  ctx.roundRect(cardX + 14, cardY + 14, cardW - 28, 92, 8);
  ctx.fill();

  ctx.fillStyle = '#f2c864';
  ctx.font = '800 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`OFFICIAL BITER CALIPER MEASURE · END ${summary.endNumber} OF ${matchState.totalEnds}`, cardX + 28, cardY + 38);

  const headline =
    summary.points === 0
      ? 'BLANK END · ZERO SCORED'
      : `${summary.scoringTeam.toUpperCase()} SCORES ${summary.points} ${summary.points === 1 ? 'POINT' : 'POINTS'}!`;

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 28px "Trebuchet MS", sans-serif';
  ctx.fillText(headline, cardX + 28, cardY + 74);

  const hammerLine =
    summary.points === 0
      ? `HAMMER RETAINED BY ${summary.nextHammerTeam.toUpperCase()}`
      : `LAST-STONE HAMMER -> ${summary.nextHammerTeam.toUpperCase()} FOR END ${Math.min(matchState.totalEnds, summary.endNumber + 1)}`;

  ctx.fillStyle = '#ffd966';
  ctx.font = '800 13.5px "Trebuchet MS", sans-serif';
  ctx.fillText(hammerLine, cardX + 28, cardY + 97);

  // Measured closest stones table
  ctx.fillStyle = '#e7d7b9';
  ctx.font = '800 13px "Trebuchet MS", sans-serif';
  ctx.fillText('RADIAL MICROMETER DISTANCES TO TEE PIN:', cardX + 24, cardY + 134);

  const topStones = summary.rankedHouseStones.slice(0, 4);
  if (topStones.length === 0) {
    ctx.fillStyle = '#a8b8c4';
    ctx.font = '700 14px "Trebuchet MS", sans-serif';
    ctx.fillText('No stones resting within the 12-foot house rings.', cardX + 24, cardY + 166);
  } else {
    topStones.forEach((entry, idx) => {
      const ry = cardY + 148 + idx * 36;
      const counts = idx < summary.points;
      ctx.fillStyle = counts ? 'rgba(32, 82, 54, 0.72)' : 'rgba(38, 44, 52, 0.65)';
      ctx.strokeStyle = counts ? '#e6b84c' : '#556270';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(cardX + 22, ry, cardW - 44, 30, 5);
      ctx.fill();
      ctx.stroke();

      const prof = TEAM_PROFILES[entry.team];
      ctx.fillStyle = prof.capFill;
      ctx.beginPath();
      ctx.arc(cardX + 39, ry + 15, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff9ec';
      ctx.font = '800 13px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`#${idx + 1} ${prof.name}`, cardX + 54, ry + 20);

      ctx.fillStyle = counts ? '#ffe48a' : '#b8c7d4';
      ctx.textAlign = 'right';
      ctx.fillText(
        `${entry.edgeGapToPinFt.toFixed(2)} ft to pin · ${counts ? 'COUNTS (+1)' : 'CUT OFF'}`,
        cardX + cardW - 34,
        ry + 20
      );
    });
  }

  // Next-end Skip Strategy Plan Box
  const nextEndPlan = evaluateEndStrategyPlan({
    hasHammer: summary.nextHammerTeam === 'ruby',
    endNumber: summary.endNumber + 1,
    totalEnds: matchState.totalEnds,
    scoreDiff: matchState.scores.ruby - matchState.scores.amber,
    stonesDelivered: 0,
  });

  const planY = cardY + 306;
  ctx.fillStyle = '#1c2a36';
  ctx.strokeStyle = '#5e8bb0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cardX + 22, planY, cardW - 44, 96, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#8ad4ff';
  ctx.font = '800 11.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('NEXT END SKIP TACTICAL PLAN:', cardX + 36, planY + 24);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 14.5px "Trebuchet MS", sans-serif';
  ctx.fillText(nextEndPlan.headline, cardX + 36, planY + 49);

  ctx.fillStyle = '#cbdce8';
  ctx.font = '700 12px "Trebuchet MS", sans-serif';
  ctx.fillText(nextEndPlan.detail, cardX + 36, planY + 74);

  // CTA Buttons (Next End / Restart Bonspiel)
  const nb = HUD_HIT_RECTS.endOverlayNext;
  ctx.fillStyle = '#1f7a48';
  ctx.strokeStyle = '#f5cb5c';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(nb.x, nb.y, nb.w, nb.h, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 15.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    matchState.phase === 'MATCH_OVER' ? 'PLAY NEW BONSPIEL [SPACE]' : 'NEXT END [SPACE]',
    nb.x + nb.w / 2,
    nb.y + 30
  );

  const rb = HUD_HIT_RECTS.endOverlayReset;
  ctx.fillStyle = '#382518';
  ctx.strokeStyle = '#b88b4a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(rb.x, rb.y, rb.w, rb.h, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f2dfc0';
  ctx.font = '800 13.5px "Trebuchet MS", sans-serif';
  ctx.fillText('RESTART [R]', rb.x + rb.w / 2, rb.y + 30);

  ctx.restore();
}

export function renderBonspielFinalOverlay(ctx, matchState) {
  renderEndMeasureOverlay(ctx, matchState);
}
