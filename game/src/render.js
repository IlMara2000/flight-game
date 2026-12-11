// The renderer: sky and sun, then the sorted scene, then the small things that make a frame look
// photographed rather than plotted — haze bands, a vignette and a little grain.

import { COLOURS } from './config.js';
import { project } from './camera.js';
import { clamp } from './math3d.js';

function css(colour, alpha = 1) {
  return `rgba(${Math.round(colour[0])},${Math.round(colour[1])},${Math.round(colour[2])},${alpha})`;
}

// The sky gradient is rebuilt only when the horizon actually moves to a new row: a fixed sky stays
// fixed, instead of being re-mixed every frame for no visible change.
let skyCache = null;

function skyGradient(ctx, sky, horizonY, width, height) {
  const key = `${Math.round(horizonY)}|${width}|${height}|${sky.top[0]}|${sky.horizon[0]}|${sky.top[2]}`;
  if (skyCache && skyCache.key === key) return skyCache.gradient;
  const gradient = ctx.createLinearGradient(0, horizonY - height * 1.15, 0, horizonY + height * 0.12);
  gradient.addColorStop(0, css(sky.top));
  gradient.addColorStop(0.55, css([
    sky.top[0] * 0.55 + sky.horizon[0] * 0.45,
    sky.top[1] * 0.55 + sky.horizon[1] * 0.45,
    sky.top[2] * 0.55 + sky.horizon[2] * 0.45,
  ]));
  gradient.addColorStop(1, css(sky.horizon));
  skyCache = { key, gradient };
  return gradient;
}

export function drawSky(ctx, camera, sky, width, height) {
  const horizon = project(camera, {
    x: camera.x + Math.sin(camera.yaw) * 9000,
    y: camera.y,
    z: camera.z + Math.cos(camera.yaw) * 9000,
  });
  const horizonY = Number.isFinite(horizon.y) ? horizon.y : height * 0.5;
  // The gradient is anchored on the true horizon, so a climb or a bank moves the sky with the world.
  ctx.fillStyle = skyGradient(ctx, sky, horizonY, width, height);
  ctx.fillRect(0, 0, width, height);

  // The sun: a disc with two halos, placed where the light actually comes from.
  const sunPoint = project(camera, {
    x: camera.x + sky.sunDir.x * 8000,
    y: camera.y + sky.sunDir.y * 8000,
    z: camera.z + sky.sunDir.z * 8000,
  });
  if (sunPoint.visible) {
    const scale = Math.min(width, height) / 620;
    const radius = 22 * scale;
    const glow = ctx.createRadialGradient(sunPoint.x, sunPoint.y, 0, sunPoint.x, sunPoint.y, radius * 7);
    glow.addColorStop(0, css(sky.sun, 0.3));
    glow.addColorStop(0.14, css(sky.sun, 0.07));
    glow.addColorStop(1, css(sky.sun, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(sunPoint.x - radius * 7, sunPoint.y - radius * 7, radius * 14, radius * 14);
    ctx.fillStyle = css(sky.sun, 0.96);
    ctx.beginPath();
    ctx.arc(sunPoint.x, sunPoint.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Haze sitting on the horizon: the band that makes distance read as distance.
  const haze = ctx.createLinearGradient(0, horizonY - height * 0.16, 0, horizonY + height * 0.05);
  haze.addColorStop(0, css(sky.haze, 0));
  haze.addColorStop(0.7, css(sky.haze, 0.28));
  haze.addColorStop(1, css(sky.haze, 0.06));
  ctx.fillStyle = haze;
  ctx.fillRect(0, horizonY - height * 0.2, width, height * 0.3);
}

function drawTree(ctx, item) {
  const height = item.heightPx;
  const width = height * 0.44;
  const crown = item.tint > 0.5 ? [64, 88, 58] : [48, 70, 50];
  const lit = item.tint > 0.5 ? [86, 108, 68] : [66, 88, 62];
  // Conifer silhouette: a dark trunk-and-shadow side and a lighter sunlit side.
  ctx.fillStyle = `rgb(${crown[0]},${crown[1]},${crown[2]})`;
  ctx.beginPath();
  ctx.moveTo(item.x, item.y - height);
  ctx.lineTo(item.x + width * 0.52, item.y - height * 0.18);
  ctx.lineTo(item.x + width * 0.3, item.y);
  ctx.lineTo(item.x - width * 0.3, item.y);
  ctx.lineTo(item.x - width * 0.52, item.y - height * 0.18);
  ctx.closePath();
  ctx.fill();
  if (height > 9) {
    ctx.fillStyle = `rgb(${lit[0]},${lit[1]},${lit[2]})`;
    ctx.beginPath();
    ctx.moveTo(item.x, item.y - height);
    ctx.lineTo(item.x - width * 0.5, item.y - height * 0.2);
    ctx.lineTo(item.x - width * 0.22, item.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawPuff(ctx, item, sky) {
  const warmth = clamp(item.warmth ?? 0, 0, 1);
  const core = [246 - warmth * 4, 244 - warmth * 10, 240 - warmth * 24];
  const gradient = ctx.createRadialGradient(item.x, item.y, item.radius * 0.1, item.x, item.y, item.radius);
  gradient.addColorStop(0, css(core, 0.5));
  gradient.addColorStop(0.45, css(core, 0.24));
  gradient.addColorStop(1, css(core, 0));
  ctx.fillStyle = gradient;
  ctx.fillRect(item.x - item.radius, item.y - item.radius, item.radius * 2, item.radius * 2);
  void sky;
}

export function renderScene(ctx, scene, sky) {
  const items = scene.items;
  items.sort((a, b) => b.depth - a.depth);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.kind === 'poly' || item.kind === 'disc') {
      const pts = item.kind === 'poly' ? item.projected.points : null;
      ctx.beginPath();
      if (pts) {
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let p = 1; p < pts.length; p += 1) ctx.lineTo(pts[p].x, pts[p].y);
      } else {
        ctx.moveTo(item.pts[0][0], item.pts[0][1]);
        for (let p = 1; p < item.pts.length; p += 1) ctx.lineTo(item.pts[p][0], item.pts[p][1]);
      }
      ctx.closePath();
      if (item.fill) {
        ctx.fillStyle = item.fill;
        ctx.fill();
      }
      if (item.stroke) {
        ctx.strokeStyle = item.stroke;
        ctx.lineWidth = item.strokeWidth || 1;
        ctx.stroke();
      }
      // A hairline of the same fill closes the seams between terrain cells.
      if (item.kind === 'poly' && item.fill && !item.stroke) {
        ctx.strokeStyle = item.fill;
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    } else if (item.kind === 'dot') {
      if (item.glow) {
        const gradient = ctx.createRadialGradient(item.x, item.y, 0, item.x, item.y, item.radius * 4.5);
        gradient.addColorStop(0, item.fill);
        gradient.addColorStop(0.35, item.fill.replace(/[\d.]+\)$/, '0.25)'));
        gradient.addColorStop(1, item.fill.replace(/[\d.]+\)$/, '0)'));
        ctx.fillStyle = gradient;
        ctx.fillRect(item.x - item.radius * 4.5, item.y - item.radius * 4.5, item.radius * 9, item.radius * 9);
      }
      ctx.fillStyle = item.fill;
      ctx.beginPath();
      ctx.arc(item.x, item.y, Math.max(0.4, item.radius), 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'tree') {
      drawTree(ctx, item);
    } else if (item.kind === 'puff') {
      drawPuff(ctx, item, sky);
    }
  }
}

// Speed streaks at the edges of the frame: motion you feel rather than read.
export function drawMotionStreaks(ctx, camera, width, height, time) {
  if (camera.speedBlur <= 0.02) return;
  const strength = camera.speedBlur;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 14; i += 1) {
    const angle = (i / 14) * Math.PI * 2 + time * 0.35;
    const inner = Math.max(width, height) * 0.34;
    const outer = Math.max(width, height) * (0.6 + 0.14 * Math.sin(time * 2 + i));
    const x0 = width / 2 + Math.cos(angle) * inner;
    const y0 = height / 2 + Math.sin(angle) * inner * 0.7;
    const x1 = width / 2 + Math.cos(angle) * outer;
    const y1 = height / 2 + Math.sin(angle) * outer * 0.7;
    ctx.strokeStyle = `rgba(226, 240, 232, ${(0.05 * strength).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawVignette(ctx, width, height) {
  const gradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.34,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.78,
  );
  gradient.addColorStop(0, 'rgba(6, 12, 16, 0)');
  gradient.addColorStop(1, 'rgba(6, 12, 16, 0.42)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

// A single scanline pass, very faint: it holds the picture together on a bright screen.
export function drawGrain(ctx, width, height, time) {
  ctx.save();
  ctx.globalAlpha = 0.035;
  ctx.fillStyle = COLOURS.hud;
  const step = 3;
  for (let y = (Math.floor(time * 60) % step); y < height; y += step) {
    ctx.fillRect(0, y, width, 1);
  }
  ctx.restore();
}
