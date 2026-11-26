// The Elk Highlands: a seeded heightmap with rolling grass, a ridge line, a coastline and a flat
// plateau at the airfield. Heights are cached, so flying costs a bilinear lookup, not noise.

import { WORLD } from './config.js';
import { clamp, fbm, ridged, smoothstep } from './math3d.js';

const SEA_FLOOR = -70;

function rawHeight(x, z) {
  const hills = 190 * (fbm(x * 0.00058, z * 0.00058, 4) - 0.5);
  const ridge = 1020 * Math.pow(ridged(x * 0.00026 + 11.3, z * 0.00026 - 4.1, 3), 1.3);
  const swell = 110 * (fbm(x * 0.0016 + 5.5, z * 0.0016 + 9.1, 2) - 0.5);
  const coast = (x + z * 0.55) * 0.016; // the west and south edges fall away to water
  const basin = -60 * Math.exp(-((x * x + (z - 900) * (z - 900)) / (2 * 1000 * 1000)));
  return hills + ridge + swell + coast + basin - 236;
}

// Flatten a disc for the airfield and blend it into the hills, so the runway is never on a slope.
function airfieldBlend(x, z, height) {
  const radius = Math.hypot(x, z);
  const t = smoothstep(WORLD.plateauRadius, WORLD.blendRadius, radius);
  return height + (WORLD.airfieldHeight - height) * (1 - t);
}

// The approach: a 5% surface runs north off the threshold and cuts a shallow valley through the
// ridge, so runway 18 can be reached at all. Ground is only ever cut down to it, never filled up.
function approachBlend(x, z, height) {
  const threshold = -WORLD.runwayLength / 2;
  const distance = threshold - z;
  if (distance <= 0 || distance > 2400) return height;
  const lateral = Math.abs(x);
  const halfWidth = 70 + distance * 0.09;
  if (lateral > halfWidth + 130) return height;
  const across = 1 - smoothstep(halfWidth, halfWidth + 130, lateral);
  const weight = across * smoothstep(0, 200, distance) * (1 - smoothstep(1700, 2400, distance));
  const ramp = WORLD.airfieldHeight + distance * 0.05;
  if (height <= ramp) return height;
  return height + (ramp - height) * weight;
}

export function buildTerrain() {
  const n = Math.round(WORLD.span / WORLD.cell);
  const heights = new Float32Array((n + 1) * (n + 1));
  const half = (n * WORLD.cell) / 2;
  let minHeight = Infinity;
  let maxHeight = -Infinity;

  for (let j = 0; j <= n; j += 1) {
    const z = j * WORLD.cell - half;
    for (let i = 0; i <= n; i += 1) {
      const x = i * WORLD.cell - half;
      const h = approachBlend(x, z, airfieldBlend(x, z, Math.max(SEA_FLOOR, rawHeight(x, z))));
      heights[j * (n + 1) + i] = h;
      if (h < minHeight) minHeight = h;
      if (h > maxHeight) maxHeight = h;
    }
  }

  return { n, cell: WORLD.cell, heights, half, minHeight, maxHeight };
}

// Bilinear height lookup; outside the map the terrain falls back to sea level so a flight off the
// edge reads as open water rather than a cliff.
export function heightAt(terrain, x, z) {
  const fx = (x + terrain.half) / terrain.cell;
  const fz = (z + terrain.half) / terrain.cell;
  if (fx < 0 || fz < 0 || fx >= terrain.n || fz >= terrain.n) return WORLD.seaLevel - 6;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;
  const stride = terrain.n + 1;
  const h00 = terrain.heights[j * stride + i];
  const h10 = terrain.heights[j * stride + i + 1];
  const h01 = terrain.heights[(j + 1) * stride + i];
  const h11 = terrain.heights[(j + 1) * stride + i + 1];
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

export function normalAt(terrain, x, z, sample = 24) {
  const hx = heightAt(terrain, x + sample, z) - heightAt(terrain, x - sample, z);
  const hz = heightAt(terrain, x, z + sample) - heightAt(terrain, x, z - sample);
  const nx = -hx;
  const nz = -hz;
  const len = Math.hypot(nx, 2 * sample, nz);
  return { x: nx / len, y: (2 * sample) / len, z: nz / len };
}

// Height plus slope, for anything that only needs to know what the ground does here.
export function sampleGround(terrain, x, z) {
  const height = heightAt(terrain, x, z);
  const normal = normalAt(terrain, x, z);
  return { height, normal, slope: 1 - normal.y };
}

export function seaMask(terrain, x, z) {
  return clamp((WORLD.seaLevel - heightAt(terrain, x, z)) / 40, 0, 1);
}
