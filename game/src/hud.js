// The cockpit glass: heading tape, speed and altitude tapes, a pitch ladder that sits on the real
// horizon, a cue for the next ring, the instrument panel, and every warning that matters.

import { COLOURS, FLIGHT, MISSIONS } from './config.js';
import { project } from './camera.js';
import { clamp, TAU } from './math3d.js';
import { heightAt } from './terrain.js';
import { nextRing } from './world.js';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const DEG = 180 / Math.PI;

function label(ctx, text, x, y, options = {}) {
  const size = options.size ?? 12;
  ctx.save();
  ctx.font = `${options.weight ?? 500} ${size}px ${MONO}`;
  ctx.fillStyle = options.colour ?? COLOURS.hud;
  ctx.textAlign = options.align ?? 'left';
  ctx.textBaseline = options.baseline ?? 'middle';
  ctx.globalAlpha = options.alpha ?? 1;
  if (options.spacing) ctx.letterSpacing = `${options.spacing}px`;
  if (options.glow) {
    ctx.shadowColor = options.colour ?? COLOURS.hud;
    ctx.shadowBlur = options.glow;
  }
  ctx.fillText(text, x, y);
  ctx.restore();
}

function line(ctx, x0, y0, x1, y1, colour, width = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
}

function boxed(ctx, x, y, w, h, options = {}) {
  ctx.save();
  ctx.fillStyle = options.fill ?? 'rgba(6, 20, 18, 0.55)';
  ctx.strokeStyle = options.stroke ?? COLOURS.hudDim;
  ctx.lineWidth = options.width ?? 1;
  const radius = options.radius ?? 3;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function headingTape(ctx, cx, y, width, heading, ui) {
  const pxPerDeg = (width / 120) * 1;
  const span = width / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - span, y - 16 * ui, width, 30 * ui);
  ctx.clip();
  for (let deg = -180; deg <= 540; deg += 5) {
    const delta = ((deg - heading * DEG + 540) % 360) - 180;
    const x = cx + delta * pxPerDeg;
    if (x < cx - span || x > cx + span) continue;
    const major = deg % 30 === 0;
    const edge = clamp(1 - Math.abs(delta) / 60, 0.15, 1);
    line(ctx, x, y + (major ? 6 : 3) * ui, x, y + (major ? 12 : 8) * ui, COLOURS.hud, major ? 1.2 : 0.8, edge * 0.9);
    if (major) {
      const number = Math.round(((deg % 360) + 360) % 360);
      const text = number === 0 ? 'N' : number === 90 ? 'E' : number === 180 ? 'S' : number === 270 ? 'W' : String(Math.round(number / 10)).padStart(2, '0');
      label(ctx, text, x, y - 6 * ui, { size: 10 * ui, align: 'center', alpha: edge * 0.85 });
    }
  }
  ctx.restore();

  boxed(ctx, cx - 26 * ui, y + 13 * ui, 52 * ui, 20 * ui, { fill: 'rgba(6, 22, 20, 0.72)' });
  label(ctx, String(Math.round(((heading * DEG) + 360) % 360)).padStart(3, '0'), cx, y + 23 * ui, {
    size: 13 * ui,
    align: 'center',
    glow: 8,
    weight: 600,
  });
  // A caret pointing at the heading bug.
  line(ctx, cx - 4 * ui, y + 33 * ui, cx, y + 37 * ui, COLOURS.hud, 1.2, 0.9);
  line(ctx, cx + 4 * ui, y + 33 * ui, cx, y + 37 * ui, COLOURS.hud, 1.2, 0.9);
}

function verticalTape(ctx, options) {
  const { x, y, height, value, step, pxPerUnit, format, mirror, title, unit, warn } = options;
  const ui = options.ui;
  const half = height / 2;
  const colour = warn ? COLOURS.hudRed : COLOURS.hud;
  ctx.save();
  for (let tick = Math.floor((value - half / pxPerUnit) / step) * step; tick <= value + half / pxPerUnit; tick += step) {
    const ty = y + (value - tick) * pxPerUnit;
    if (ty < y - half || ty > y + half) continue;
    const major = Math.abs(tick % (step * 5)) < 0.001;
    const tickX = mirror ? x - 5 * ui : x + 5 * ui;
    line(ctx, tickX, ty, mirror ? x - (major ? 14 : 10) * ui : x + (major ? 14 : 10) * ui, ty, colour, major ? 1.1 : 0.7, major ? 0.8 : 0.45);
    if (major) {
      label(ctx, format(tick), mirror ? x - 18 * ui : x + 18 * ui, ty, {
        size: 10 * ui,
        align: mirror ? 'right' : 'left',
        alpha: 0.8,
      });
    }
  }
  // The tape's own edge, brighter than its ticks.
  line(ctx, x, y - half, x, y + half, colour, 1, 0.5);
  ctx.restore();

  const boxW = 62 * ui;
  const boxX = mirror ? x - boxW - 6 * ui : x + 6 * ui;
  boxed(ctx, boxX, y - 12 * ui, boxW, 24 * ui, { fill: 'rgba(6, 22, 20, 0.78)' });
  label(ctx, format(value), mirror ? boxX + boxW - 6 * ui : boxX + 6 * ui, y, {
    size: 14 * ui,
    align: mirror ? 'right' : 'left',
    weight: 600,
    colour,
    glow: 7,
  });
  label(ctx, unit, mirror ? boxX + 6 * ui : boxX + boxW - 6 * ui, y, { size: 8 * ui, align: mirror ? 'left' : 'right', alpha: 0.82 });
  label(ctx, title, mirror ? x - 20 * ui : x + 20 * ui, y - half - 10 * ui, {
    size: 9 * ui,
    align: mirror ? 'right' : 'left',
    alpha: 0.82,
    spacing: 1.4,
  });
}

function pitchLadder(ctx, cx, cy, focal, pitch, roll, ui, width) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  ctx.globalAlpha = 0.9;
  for (let deg = -60; deg <= 60; deg += 5) {
    const theta = (deg / DEG) - (pitch);
    const y = -focal * Math.tan(theta);
    if (Math.abs(y) > ctx.canvas.height) continue;
    const major = deg % 10 === 0;
    const w = (major ? 54 : 30) * ui;
    const gap = deg === 0 ? 0 : 8 * ui;
    if (deg === 0) {
      line(ctx, -150 * ui, y, -gap - 34 * ui, y, '#dcece2', 1.5, 0.5);
      line(ctx, gap + 34 * ui, y, 150 * ui, y, '#dcece2', 1.5, 0.5);
      continue;
    }
    ctx.save();
    ctx.strokeStyle = COLOURS.hud;
    ctx.lineWidth = major ? 1.2 : 0.8;
    ctx.setLineDash(deg < 0 ? [5 * ui, 4 * ui] : []);
    ctx.globalAlpha = major ? 0.85 : 0.5;
    ctx.beginPath();
    ctx.moveTo(-w - gap, y);
    ctx.lineTo(-gap, y);
    ctx.moveTo(gap, y);
    ctx.lineTo(w + gap, y);
    ctx.stroke();
    ctx.restore();
    if (major) {
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.font = `500 ${9 * ui}px ${MONO}`;
      ctx.fillStyle = COLOURS.hud;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${deg > 0 ? '+' : ''}${deg}`, -w - gap - 4 * ui, y);
      ctx.textAlign = 'left';
      ctx.fillText(`${deg > 0 ? '+' : ''}${deg}`, w + gap + 4 * ui, y);
      ctx.restore();
    }
  }
  ctx.restore();
  void width;
}

function bankScale(ctx, cx, cy, radius, roll, ui) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = COLOURS.hud;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, radius, -Math.PI * 0.5 - 0.55, -Math.PI * 0.5 + 0.55);
  ctx.stroke();
  for (const mark of [-0.52, -0.26, 0, 0.26, 0.52]) {
    const angle = -Math.PI * 0.5 + mark;
    const inner = radius - (mark === 0 ? 9 : 5) * ui;
    line(
      ctx,
      Math.cos(angle) * inner,
      Math.sin(angle) * inner,
      Math.cos(angle) * radius,
      Math.sin(angle) * radius,
      COLOURS.hud,
      mark === 0 ? 1.4 : 1,
      0.9,
    );
  }
  ctx.globalAlpha = 1;
  ctx.rotate(roll);
  ctx.fillStyle = COLOURS.hudAmber;
  ctx.beginPath();
  ctx.moveTo(0, -radius - 2 * ui);
  ctx.lineTo(-4 * ui, -radius - 10 * ui);
  ctx.lineTo(4 * ui, -radius - 10 * ui);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function ringCue(ctx, camera, world, aircraft, ui) {
  const ring = nextRing(world);
  if (!ring) return;
  const distance = Math.hypot(ring.x - aircraft.x, ring.y - aircraft.y, ring.z - aircraft.z);
  const point = project(camera, { x: ring.x, y: ring.y, z: ring.z });
  const w = camera.width;
  const h = camera.height;
  const margin = 54 * ui;
  if (point.visible && point.x > margin && point.x < w - margin && point.y > margin && point.y < h - margin) {
    const size = clamp((ring.radius / Math.max(point.depth, 1)) * camera.focal, 12 * ui, 320 * ui);
    // Close in, the gate itself is the cue; the ring around it would only clutter the frame.
    if (distance > 140) {
      ctx.save();
      ctx.strokeStyle = COLOURS.ring;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.9;
      ctx.setLineDash([6 * ui, 5 * ui]);
      ctx.beginPath();
      ctx.arc(point.x, point.y, size * 0.5 + 6 * ui, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = point.x + dx * (size * 0.5 + 14 * ui);
      const y = point.y + dy * (size * 0.5 + 14 * ui);
      line(ctx, x, y, x - dx * 7 * ui, y, COLOURS.ring, 1.4, 0.95);
      line(ctx, x, y, x, y - dy * 7 * ui, COLOURS.ring, 1.4, 0.95);
    }
    label(ctx, `${(distance / 1000).toFixed(distance > 1000 ? 2 : 2)} KM`, point.x, point.y + size * 0.5 + 22 * ui, {
      size: 10 * ui,
      align: 'center',
      colour: COLOURS.ring,
      glow: 6,
    });
  } else {
    // Off screen: an arrow at the rim pointing the way you have to turn.
    const bearing = Math.atan2(ring.x - aircraft.x, ring.z - aircraft.z);
    const turn = Math.atan2(Math.sin(bearing - aircraft.yaw), Math.cos(bearing - aircraft.yaw));
    const angle = -Math.PI / 2 + clamp(turn, -1.2, 1.2);
    const cx = w / 2 + Math.cos(angle) * Math.min(w, h) * 0.38;
    const cy = h / 2 + Math.sin(angle) * Math.min(w, h) * 0.38;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillStyle = COLOURS.ring;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, -9 * ui);
    ctx.lineTo(8 * ui, 7 * ui);
    ctx.lineTo(0, 3 * ui);
    ctx.lineTo(-8 * ui, 7 * ui);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    label(ctx, 'NEXT RING', cx, cy + 20 * ui, { size: 9 * ui, align: 'center', colour: COLOURS.ring, alpha: 0.8 });
  }
}

function minimap(ctx, x, y, radius, world, aircraft, ui) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fillStyle = 'rgba(6, 20, 18, 0.6)';
  ctx.fill();
  ctx.strokeStyle = COLOURS.hudDim;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();
  const scale = (radius * 1.8) / 6000;
  const px = (wx, wz) => x + (wx - aircraft.x) * scale;
  const py = (wx, wz) => y + (wz - aircraft.z) * scale;

  // Runway as a bright bar, the beacon as a dot.
  ctx.strokeStyle = 'rgba(230, 240, 232, 0.75)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(px(0, -650), py(0, -650));
  ctx.lineTo(px(0, 650), py(0, 650));
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 122, 96, 0.9)';
  ctx.beginPath();
  ctx.arc(px(world.beacon.x, world.beacon.z), py(world.beacon.x, world.beacon.z), 2, 0, TAU);
  ctx.fill();

  for (const ring of world.rings) {
    const rxp = px(ring.x, ring.z);
    const ryp = py(ring.x, ring.z);
    if (Math.hypot(rxp - x, ryp - y) > radius + 6) continue;
    ctx.strokeStyle = ring.passed ? 'rgba(150, 190, 180, 0.4)' : COLOURS.ring;
    ctx.lineWidth = ring.index === aircraft.nextRingIndex ? 2 : 1;
    ctx.beginPath();
    ctx.arc(rxp, ryp, ring.index === aircraft.nextRingIndex ? 4 : 2.6, 0, TAU);
    ctx.stroke();
  }

  // Range rings and the north mark.
  ctx.strokeStyle = 'rgba(157, 255, 196, 0.16)';
  ctx.lineWidth = 1;
  for (const r of [0.45, 0.8]) {
    ctx.beginPath();
    ctx.arc(x, y, radius * r, 0, TAU);
    ctx.stroke();
  }
  label(ctx, 'N', x, y - radius + 9 * ui, { size: 9 * ui, align: 'center', alpha: 0.7 });

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI - aircraft.yaw);
  ctx.fillStyle = COLOURS.hudAmber;
  ctx.beginPath();
  ctx.moveTo(0, -6 * ui);
  ctx.lineTo(4.4 * ui, 5 * ui);
  ctx.lineTo(0, 2.6 * ui);
  ctx.lineTo(-4.4 * ui, 5 * ui);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function gauge(ctx, cx, cy, r, ui, paint) {
  ctx.save();
  const glass = ctx.createRadialGradient(cx, cy - r * 0.4, r * 0.1, cx, cy, r);
  glass.addColorStop(0, 'rgba(28, 46, 46, 0.96)');
  glass.addColorStop(1, 'rgba(6, 16, 18, 0.96)');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 226, 218, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(214, 226, 218, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4 * ui, 0, TAU);
  ctx.stroke();
  paint(ctx, cx, cy, r);
  ctx.restore();
  void ui;
}

function needle(ctx, cx, cy, length, angle, colour, width) {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.sin(angle) * length * 0.18, cy + Math.cos(angle) * length * 0.18);
  ctx.lineTo(cx + Math.sin(angle) * length, cy - Math.cos(angle) * length);
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(cx, cy, width * 1.2, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function attitudeGauge(ctx, cx, cy, r, aircraft) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4, 0, TAU);
  ctx.clip();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(aircraft.roll);
  const offset = clamp(aircraft.pitch * r * 1.6, -r, r);
  ctx.fillStyle = '#2c5a74';
  ctx.fillRect(-r * 2, -r * 2 + offset, r * 4, r * 2);
  ctx.fillStyle = '#6a5638';
  ctx.fillRect(-r * 2, offset, r * 4, r * 2);
  ctx.strokeStyle = 'rgba(240, 246, 240, 0.9)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-r * 1.4, offset);
  ctx.lineTo(r * 1.4, offset);
  ctx.stroke();
  for (const mark of [-0.5, -0.25, 0.25, 0.5]) {
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, offset + mark * r);
    ctx.lineTo(r * 0.3, offset + mark * r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = COLOURS.hudAmber;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy);
  ctx.lineTo(cx - 4, cy);
  ctx.moveTo(cx + 4, cy);
  ctx.lineTo(cx + 11, cy);
  ctx.moveTo(cx, cy - 3);
  ctx.lineTo(cx, cy + 1);
  ctx.stroke();
  ctx.restore();
}

function airspeedGauge(ctx, cx, cy, r, aircraft, ui) {
  const kph = aircraft.speed * 3.6;
  gauge(ctx, cx, cy, r, ui, (c, x, y, radius) => {
    for (let i = 0; i <= 40; i += 1) {
      const angle = -Math.PI * 0.75 + (i / 40) * Math.PI * 1.5;
      const major = i % 5 === 0;
      const inner = radius - (major ? 10 : 6) * ui;
      line(
        ctx,
        x + Math.cos(angle) * inner,
        y + Math.sin(angle) * inner,
        x + Math.cos(angle) * (radius - 3 * ui),
        y + Math.sin(angle) * (radius - 3 * ui),
        '#dbe9df',
        major ? 1.3 : 0.8,
        major ? 0.85 : 0.45,
      );
      if (major) {
        label(ctx, String(Math.round((i / 40) * 400)), x + Math.cos(angle) * (radius - 17 * ui), y + Math.sin(angle) * (radius - 17 * ui), {
          size: 8 * ui,
          align: 'center',
          colour: '#dbe9df',
          alpha: 0.75,
        });
      }
    }
    const clamped = clamp(kph / 400, 0, 1);
    needle(ctx, x, y, radius - 6 * ui, -Math.PI * 0.75 + clamped * Math.PI * 1.5, COLOURS.hudAmber, 1.8);
    label(ctx, 'AIRSPEED', x, y + radius * 0.55, { size: 7 * ui, align: 'center', alpha: 0.5, colour: '#dbe9df' });
    label(ctx, `${Math.round(kph)}`, x, y + radius * 0.78, { size: 10 * ui, align: 'center', colour: COLOURS.hud, glow: 5 });
  });
}

function altimeterGauge(ctx, cx, cy, r, aircraft, ui) {
  const feet = aircraft.y * 3.281;
  gauge(ctx, cx, cy, r, ui, (c, x, y, radius) => {
    for (let i = 0; i < 50; i += 1) {
      const angle = (i / 50) * TAU;
      const major = i % 5 === 0;
      const inner = radius - (major ? 10 : 6) * ui;
      line(
        ctx,
        x + Math.cos(angle) * inner,
        y + Math.sin(angle) * inner,
        x + Math.cos(angle) * (radius - 3 * ui),
        y + Math.sin(angle) * (radius - 3 * ui),
        '#dbe9df',
        major ? 1.2 : 0.7,
        major ? 0.8 : 0.4,
      );
    }
    const angle = (feet % 1000) / 1000 * TAU - Math.PI / 2;
    needle(ctx, x, y, radius - 8 * ui, -angle + Math.PI / 2 + Math.PI * 0.5, COLOURS.hudAmber, 1.8);
    label(ctx, 'ALT FT', x, y + radius * 0.55, { size: 7 * ui, align: 'center', alpha: 0.5, colour: '#dbe9df' });
    label(ctx, `${Math.round(feet / 10) * 10}`, x, y + radius * 0.78, { size: 10 * ui, align: 'center', colour: COLOURS.hud, glow: 5 });
  });
}

function headingGauge(ctx, cx, cy, r, aircraft, ui) {
  gauge(ctx, cx, cy, r, ui, (c, x, y, radius) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-aircraft.yaw);
    for (let deg = 0; deg < 360; deg += 10) {
      const angle = (deg / 360) * TAU - Math.PI / 2;
      const major = deg % 30 === 0;
      const inner = radius - (major ? 9 : 5) * ui;
      line(
        ctx,
        Math.cos(angle) * inner,
        Math.sin(angle) * inner,
        Math.cos(angle) * (radius - 3 * ui),
        Math.sin(angle) * (radius - 3 * ui),
        '#dbe9df',
        major ? 1.2 : 0.7,
        major ? 0.85 : 0.4,
      );
      if (major) {
        label(ctx, deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10), Math.cos(angle) * (radius - 16 * ui), Math.sin(angle) * (radius - 16 * ui), {
          size: 8 * ui,
          align: 'center',
          colour: '#dbe9df',
          alpha: 0.8,
        });
      }
    }
    ctx.restore();
    ctx.strokeStyle = COLOURS.hudAmber;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y - radius + 6 * ui);
    ctx.lineTo(x - 4 * ui, y - radius + 13 * ui);
    ctx.moveTo(x, y - radius + 6 * ui);
    ctx.lineTo(x + 4 * ui, y - radius + 13 * ui);
    ctx.stroke();
    label(ctx, 'HDG', x, y + radius * 0.55, { size: 7 * ui, align: 'center', alpha: 0.5, colour: '#dbe9df' });
    label(ctx, String(Math.round(((aircraft.yaw * DEG) + 360) % 360)).padStart(3, '0'), x, y + radius * 0.78, {
      size: 10 * ui,
      align: 'center',
      colour: COLOURS.hud,
      glow: 5,
    });
  });
}

function verticalSpeedGauge(ctx, cx, cy, r, aircraft, ui) {
  const fpm = aircraft.verticalSpeed * 196.85;
  gauge(ctx, cx, cy, r, ui, (c, x, y, radius) => {
    for (let i = 0; i <= 10; i += 1) {
      const angle = -Math.PI * 0.5 + (i / 10 - 0.5) * Math.PI;
      const major = i % 5 === 0;
      const inner = radius - (major ? 9 : 5) * ui;
      line(
        ctx,
        x + Math.cos(angle) * inner,
        y + Math.sin(angle) * inner,
        x + Math.cos(angle) * (radius - 3 * ui),
        y + Math.sin(angle) * (radius - 3 * ui),
        '#dbe9df',
        major ? 1.2 : 0.7,
        major ? 0.8 : 0.4,
      );
    }
    needle(ctx, x, y, radius - 8 * ui, -Math.PI * 0.5 + clamp(fpm / 2000, -1, 1) * Math.PI * 0.5, COLOURS.hudAmber, 1.8);
    label(ctx, 'VSI', x, y + radius * 0.55, { size: 7 * ui, align: 'center', alpha: 0.5, colour: '#dbe9df' });
    label(ctx, `${fpm > 0 ? '+' : ''}${Math.round(fpm / 10) * 10}`, x, y + radius * 0.8, {
      size: 9 * ui,
      align: 'center',
      colour: COLOURS.hud,
    });
  });
}

function panel(ctx, x, y, width, height, ui, aircraft, view) {
  const radius = 12 * ui;
  ctx.save();
  ctx.fillStyle = 'rgba(12, 22, 24, 0.42)';
  ctx.strokeStyle = 'rgba(206, 220, 210, 0.26)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
  ctx.stroke();
  // A highlight along the top edge, like the lip of a real glareshield.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.moveTo(x + radius, y + 1);
  ctx.lineTo(x + width - radius, y + 1);
  ctx.stroke();
  ctx.restore();

  const r = height * 0.31;
  const cy = y + height * 0.52;
  if (view === 'cockpit') {
    const gap = (width - 30 * ui) / 5.6;
    let cx = x + gap * 0.7;
    for (const draw of [attitudeGauge, headingGauge, airspeedGauge, altimeterGauge, verticalSpeedGauge]) {
      if (draw === attitudeGauge) draw(ctx, cx, cy, r, aircraft);
      else draw(ctx, cx, cy, r, aircraft, ui);
      cx += gap;
    }
    // The fuel gauge, the one bar a pilot watches when the tank is small.
    const barX = x + width - gap * 0.42;
    const barH = height * 0.56;
    const barY = cy - barH * 0.5;
    ctx.save();
    ctx.fillStyle = 'rgba(6, 16, 18, 0.85)';
    ctx.strokeStyle = 'rgba(214, 226, 218, 0.45)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, 11 * ui, barH, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = aircraft.fuel < 20 ? COLOURS.hudRed : COLOURS.hud;
    ctx.beginPath();
    ctx.roundRect(barX + 2 * ui, barY + barH * (1 - aircraft.fuel / 100) + 2, 7 * ui, Math.max(0, barH - 4) * (aircraft.fuel / 100), 2);
    ctx.fill();
    label(ctx, 'FUEL', barX + 5.5 * ui, barY - 8 * ui, { size: 7.5 * ui, align: 'center', alpha: 0.7 });
    ctx.restore();
  } else {
    const gap = width / 3.6;
    const small = r * 1.05;
    airspeedGauge(ctx, x + gap * 0.75, cy, small, aircraft, ui);
    attitudeGauge(ctx, x + gap * 1.75, cy, small, aircraft);
    altimeterGauge(ctx, x + gap * 2.75, cy, small, aircraft, ui);
  }
}

function cockpitFrame(ctx, width, height, ui, panelY) {
  // Canopy bows, A-pillars and the glareshield: enough structure to read as sitting inside the
  // aircraft, and enough gap in the middle that the view stays clear.
  const glass = ctx.createLinearGradient(0, 0, 0, height);
  glass.addColorStop(0, 'rgba(12, 18, 20, 0.5)');
  glass.addColorStop(0.18, 'rgba(12, 18, 20, 0.05)');
  glass.addColorStop(0.7, 'rgba(12, 18, 20, 0)');
  glass.addColorStop(1, 'rgba(10, 14, 16, 0.85)');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.strokeStyle = 'rgba(24, 32, 34, 0.92)';
  ctx.lineCap = 'round';
  // Centre canopy bow, short enough to frame the view rather than cut it.
  ctx.lineWidth = 4 * ui;
  ctx.beginPath();
  ctx.moveTo(width * 0.5, -10);
  ctx.lineTo(width * 0.5, height * 0.075);
  ctx.stroke();
  // Canopy corners: quarter arcs at the top of the windshield.
  ctx.lineWidth = 7 * ui;
  ctx.beginPath();
  ctx.moveTo(-20, height * 0.16);
  ctx.quadraticCurveTo(width * 0.05, -10, width * 0.16, -20);
  ctx.moveTo(width + 20, height * 0.16);
  ctx.quadraticCurveTo(width * 0.95, -10, width * 0.84, -20);
  ctx.stroke();
  ctx.restore();
  void panelY;
}

function missionPanel(ctx, x, y, ui, game) {
  const mission = MISSIONS.find((m) => m.id === game.world.mission);
  const panelWidth = 246 * ui;
  boxed(ctx, x, y, panelWidth, 86 * ui, { fill: 'rgba(6, 20, 18, 0.66)', radius: 4 });
  label(ctx, mission ? mission.name : 'FREE FLIGHT', x + 12 * ui, y + 15 * ui, { size: 13 * ui, weight: 700, spacing: 2, glow: 7 });
  const total = game.world.rings.length;
  const passed = game.world.rings.filter((ring) => ring.passed).length;
  let detail = total ? `RINGS ${passed}/${total}` : 'NO GATES';
  if (game.world.mission === 'landing') detail = game.aircraft.onGround ? 'ROLLOUT' : 'FINAL APPROACH';
  label(ctx, detail, x + 12 * ui, y + 34 * ui, { size: 10 * ui, alpha: 0.95, spacing: 1.4 });

  // Fuel: the clock of every sortie.
  const fuelW = panelWidth - 24 * ui;
  ctx.save();
  ctx.fillStyle = 'rgba(6, 16, 18, 0.7)';
  ctx.fillRect(x + 12 * ui, y + 47 * ui, fuelW, 6 * ui);
  ctx.fillStyle = game.aircraft.fuel < 20 ? COLOURS.hudRed : game.aircraft.fuel < 40 ? COLOURS.hudAmber : COLOURS.hud;
  ctx.fillRect(x + 12 * ui, y + 47 * ui, fuelW * (game.aircraft.fuel / 100), 6 * ui);
  ctx.restore();
  label(ctx, `FUEL ${Math.round(game.aircraft.fuel)}%`, x + 12 * ui, y + 66 * ui, { size: 9 * ui, alpha: 0.88, spacing: 1.1 });

  const elapsed = game.clock;
  label(ctx, `T+${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}`, x + panelWidth - 12 * ui, y + 66 * ui, {
    size: 9.5 * ui,
    align: 'right',
    alpha: 0.95,
  });
  label(ctx, `THR ${Math.round(game.aircraft.throttle * 100)}%`, x + panelWidth - 12 * ui, y + 34 * ui, {
    size: 9.5 * ui,
    align: 'right',
    alpha: 0.95,
  });
  if (game.aircraft.damage > 0.01) {
    label(ctx, `DMG ${Math.round(game.aircraft.damage * 100)}%`, x + panelWidth - 12 * ui, y + 16 * ui, {
      size: 9.5 * ui,
      align: 'right',
      colour: COLOURS.hudRed,
      alpha: 0.95,
    });
  }
}

function warnings(ctx, cx, cy, ui, game) {
  const aircraft = game.aircraft;
  let y = cy + 96 * ui;
  const flash = 0.55 + 0.45 * Math.sin(game.time * 9);
  const show = (text, colour = COLOURS.hudAmber) => {
    label(ctx, text, cx, y, { size: 13 * ui, align: 'center', weight: 700, colour, spacing: 3, glow: 10, alpha: flash });
    y += 20 * ui;
  };
  if (aircraft.crashed) show('IMPACT', COLOURS.hudRed);
  else if (game.stall) show('STALL', COLOURS.hudRed);
  else if (game.terrainWarn) show('PULL UP', COLOURS.hudRed);
  if (aircraft.fuel <= 0) show('FLAMEOUT', COLOURS.hudRed);
  else if (aircraft.fuel < 18) show('LOW FUEL', COLOURS.hudAmber);
  if (game.groundProximity && !game.terrainWarn) show('SINK', COLOURS.hudAmber);
  if (aircraft.overSpeed > 0.2) show('OVERSPEED', COLOURS.hudAmber);
  void heightAt;
  void FLIGHT;
}

function helpStrip(ctx, width, height, ui, touch) {
  // Touch users have no keyboard: the title card and debrief carry the tap hint instead.
  if (touch) return;
  const narrow = width < 560;
  const text = narrow
    ? 'W/S PITCH · A/D ROLL · P PAUSE · R RESTART'
    : 'W/S PITCH · A/D ROLL · Q/E RUDDER · SHIFT/CTRL THROTTLE · V VIEW · P PAUSE · R RESTART';
  const h = (narrow ? 28 : 24) * (narrow ? 1 : ui);
  ctx.save();
  ctx.fillStyle = 'rgba(4, 12, 14, 0.68)';
  ctx.fillRect(0, height - h, width, h);
  ctx.restore();
  label(ctx, text, width / 2, height - h / 2, { size: narrow ? 9.5 : 9.5 * ui, align: 'center', alpha: 0.9, spacing: 1.2 });
}

export function drawHud(ctx, game) {
  const camera = game.camera;
  const width = game.width;
  const height = game.height;
  const ui = clamp(Math.min(width / 1280, height / 620), 0.72, 1.5);
  const aircraft = game.aircraft;

  ctx.save();
  headingTape(ctx, width / 2, 22 * ui, 460 * ui, aircraft.yaw, ui);
  verticalTape(ctx, {
    x: 34 * ui,
    y: height * 0.5 - 20 * ui,
    height: 210 * ui,
    value: aircraft.speed * 3.6,
    step: 10,
    pxPerUnit: 1.15 * ui,
    format: (v) => String(Math.round(v)),
    mirror: false,
    title: 'IAS',
    unit: 'KM/H',
    ui,
    warn: aircraft.speed < FLIGHT.stallSpeed + 4,
  });
  verticalTape(ctx, {
    x: width - 34 * ui,
    y: height * 0.5 - 20 * ui,
    height: 210 * ui,
    value: aircraft.y,
    step: 50,
    pxPerUnit: 0.42 * ui,
    format: (v) => String(Math.round(v)),
    mirror: true,
    title: 'ALT',
    unit: 'M',
    ui,
    warn: game.terrainWarn,
  });
  pitchLadder(ctx, width / 2, height / 2, camera.focal, camera.pitch, camera.roll, ui, width);
  bankScale(ctx, width / 2, height / 2, 96 * ui, aircraft.roll, ui);

  // Flight path marker: where the aircraft is actually going.
  const fpm = project(camera, {
    x: aircraft.x + Math.sin(aircraft.yaw) * 200,
    y: aircraft.y + Math.tan(aircraft.pitch) * 200 + (aircraft.stalled ? -26 : 0),
    z: aircraft.z + Math.cos(aircraft.yaw) * 200,
  });
  if (fpm.visible) {
    ctx.save();
    ctx.strokeStyle = COLOURS.hud;
    ctx.lineWidth = 1.3;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(fpm.x, fpm.y, 5 * ui, 0, TAU);
    ctx.moveTo(fpm.x - 12 * ui, fpm.y);
    ctx.lineTo(fpm.x - 5 * ui, fpm.y);
    ctx.moveTo(fpm.x + 5 * ui, fpm.y);
    ctx.lineTo(fpm.x + 12 * ui, fpm.y);
    ctx.moveTo(fpm.x, fpm.y - 5 * ui);
    ctx.lineTo(fpm.x, fpm.y - 9 * ui);
    ctx.stroke();
    ctx.restore();
  }

  ringCue(ctx, camera, game.world, aircraft, ui);
  // On a narrow screen the heading tape and the mission panel would collide: stack them.
  missionPanel(ctx, 22 * ui, (width < 560 ? 64 : 22) * ui, ui, game);

  const panelW = game.view === 'cockpit' ? Math.min(width * 0.56, 560 * ui) : Math.min(width * 0.42, 420 * ui);
  const panelH = (game.view === 'cockpit' ? 140 : 106) * ui;
  const panelX = width * 0.5 - panelW * 0.5;
  const panelY = height - panelH - (width < 560 ? 48 : 22) * ui;
  if (game.view === 'cockpit') cockpitFrame(ctx, width, height, ui, panelY);
  panel(ctx, panelX, panelY, panelW, panelH, ui, aircraft, game.view);

  // Throttle strip under the panel's left corner.
  const throttleW = 96 * ui;
  const throttleX = panelX + panelW + 16 * ui;
  if (throttleX + throttleW < width - 20 * ui) {
    boxed(ctx, throttleX, panelY + panelH - 46 * ui, throttleW, 46 * ui, { fill: 'rgba(6, 20, 18, 0.5)' });
    label(ctx, 'THROTTLE', throttleX + 8 * ui, panelY + panelH - 36 * ui, { size: 7.5 * ui, alpha: 0.6, spacing: 1.2 });
    ctx.save();
    ctx.fillStyle = 'rgba(6, 16, 18, 0.8)';
    ctx.fillRect(throttleX + 8 * ui, panelY + panelH - 22 * ui, throttleW - 16 * ui, 7 * ui);
    ctx.fillStyle = aircraft.throttle > 0.92 ? COLOURS.hudAmber : COLOURS.hud;
    ctx.fillRect(throttleX + 8 * ui, panelY + panelH - 22 * ui, (throttleW - 16 * ui) * aircraft.throttle, 7 * ui);
    ctx.restore();
    if (aircraft.onGround) label(ctx, 'BRAKES', throttleX + throttleW - 8 * ui, panelY + panelH - 36 * ui, { size: 7.5 * ui, align: 'right', colour: COLOURS.hudAmber, alpha: 0.9 });
  }

  minimap(ctx, width - 84 * ui, height - (width < 560 ? 102 : 84) * ui, 58 * ui, game.world, aircraft, ui);
  warnings(ctx, width / 2, height / 2, ui, game);
  helpStrip(ctx, width, height, ui, game.touch);
  ctx.restore();
}
