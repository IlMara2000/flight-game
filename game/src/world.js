// The world beside the terrain: sun and sky for a given hour, the airfield with its runway and
// lights, the survey rings of each sortie, trees, clouds and the buildings on the field.

import { WORLD } from './config.js';
import { clamp, forwardVector, hash2, mulberry32, smoothstep } from './math3d.js';
import { heightAt } from './terrain.js';

export const MISSION_IDS = ['free', 'rings', 'canyon', 'landing'];

// Sun, sky and fog for an hour given as 0 (sunrise) to 1 (sunset). Everything that is painted
// takes its light from here, so terrain, aircraft and HUD agree on the time of day.
export function skyFor(timeOfDay) {
  const t = clamp(timeOfDay, 0, 1);
  const elevation = Math.sin(Math.PI * t) * 0.95;
  const azimuth = (t - 0.5) * 2.2;
  const sunDir = {
    x: Math.sin(azimuth) * Math.cos(elevation),
    y: Math.sin(elevation),
    z: Math.cos(azimuth) * Math.cos(elevation),
  };
  const low = 1 - smoothstep(0.06, 0.55, Math.max(0, elevation));
  const top = [30 + 22 * low, 62 - 12 * low, 104 - 26 * low];
  const horizon = [176 + 44 * low, 188 + 22 * low, 178 + 6 * low];
  const sun = [255, 238 - 36 * low, 208 - 74 * low];
  const haze = [196 + 26 * low, 198 + 12 * low, 190 + 2 * low];
  const ambient = 0.42 + 0.16 * (1 - low);
  return { timeOfDay: t, elevation, azimuth, sunDir, top, horizon, sun, haze, ambient, low };
}

// The runway runs north-south on the plateau; runwayPoint(0) is its southern threshold.
export function runwayPoint(fraction) {
  const z = -WORLD.runwayLength / 2 + WORLD.runwayLength * fraction;
  return { x: 0, y: WORLD.airfieldHeight, z };
}

function buildRunway() {
  const halfLength = WORLD.runwayLength / 2;
  const halfWidth = WORLD.runwayWidth / 2;
  const lights = [];
  for (let i = 0; i <= 26; i += 1) {
    const z = -halfLength + (WORLD.runwayLength * i) / 26;
    lights.push({ x: -halfWidth - 3, z, colour: 'edge' });
    lights.push({ x: halfWidth + 3, z, colour: 'edge' });
  }
  const approach = [];
  for (let i = 1; i <= 7; i += 1) {
    const z = -halfLength - i * 30;
    approach.push({ x: 0, z, kind: 'centre' });
    if (i > 1) {
      approach.push({ x: -7 * i * 0.6, z, kind: 'bar' });
      approach.push({ x: 7 * i * 0.6, z, kind: 'bar' });
    }
  }
  const papi = [-halfWidth - 8, -halfWidth - 14, -halfWidth - 20, -halfWidth - 26].map((x, index) => ({
    x,
    z: -halfLength + 150 + index * 12,
    side: index,
  }));
  return { halfLength, halfWidth, lights, approach, papi, heading: WORLD.runwayHeading };
}

function buildAirfieldProps() {
  const y = WORLD.airfieldHeight;
  const props = [];
  // Two hangars and an apron west of the runway.
  props.push({ kind: 'box', x: -120, y, z: 40, w: 46, h: 13, d: 34, yaw: 0, colour: [118, 118, 122] });
  props.push({ kind: 'box', x: -120, y, z: 130, w: 46, h: 13, d: 34, yaw: 0, colour: [108, 110, 114] });
  props.push({ kind: 'box', x: -108, y, z: -70, w: 16, h: 22, d: 16, yaw: 0.2, colour: [126, 124, 118] });
  // The control tower: a shaft and a lit cab.
  props.push({ kind: 'box', x: -86, y, z: -180, w: 9, h: 26, d: 9, yaw: 0, colour: [136, 132, 124] });
  props.push({ kind: 'box', x: -86, y: y + 26, z: -180, w: 15, h: 7, d: 15, yaw: 0, colour: [86, 108, 118], glass: true });
  // Fuel bowser and a wind sock pole.
  props.push({ kind: 'box', x: -70, y, z: -20, w: 6, h: 3.4, d: 3, yaw: 0.6, colour: [176, 116, 78] });
  props.push({ kind: 'mast', x: 46, y, z: -240, h: 8 });
  return props;
}

// The ring course sweeps an arc across the highlands, so every gate sits over land and the aircraft
// comes back to where it started: a survey loop, not a straight line out to sea.
export function buildRings(missionId, terrain) {
  const rings = [];
  const lowLevel = missionId === 'canyon';
  const count = lowLevel ? 5 : missionId === 'rings' ? 9 : 0;
  if (!count) return rings;
  const rand = mulberry32(0x51c1 + count);
  const startBearing = lowLevel ? 0.32 : 0.12;
  const sweep = lowLevel ? Math.PI * 0.42 : Math.PI * 1.15;
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / (count - 1);
    const bearing = startBearing + sweep * t;
    const radius = (lowLevel ? 980 : 1650) + Math.sin(i * 1.9) * (lowLevel ? 160 : 330) + t * (lowLevel ? 260 : 240);
    const x = Math.sin(bearing) * radius;
    const z = Math.cos(bearing) * radius;
    const ground = Math.max(24, heightAt(terrain, x, z));
    const clearance = lowLevel ? 32 + rand() * 20 : 105 + rand() * 70;
    rings.push({
      index: i,
      x,
      y: ground + clearance,
      z,
      radius: lowLevel ? 25 : 32,
      heading: bearing + Math.PI * 0.5,
      pulse: rand() * 6.28,
      passed: false,
    });
  }
  return rings;
}

function buildTrees(terrain, rand) {
  const trees = [];
  for (let i = 0; i < 2600; i += 1) {
    const angle = rand() * Math.PI * 2;
    const radius = 420 + Math.pow(rand(), 0.55) * 3400;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const ground = heightAt(terrain, x, z);
    if (ground < 96 || ground > 760) continue;
    const slope = Math.abs(heightAt(terrain, x + 12, z) - heightAt(terrain, x - 12, z)) / 24;
    if (slope > 0.9) continue;
    trees.push({ x, y: ground, z, size: 7 + rand() * 12, tint: rand() });
  }
  return trees;
}

function buildClouds(rand) {
  const clouds = [];
  for (let i = 0; i < 16; i += 1) {
    const angle = rand() * Math.PI * 2;
    const radius = 1200 + rand() * 3600;
    const base = {
      x: Math.cos(angle) * radius,
      y: 720 + rand() * 620,
      z: Math.sin(angle) * radius,
      puffs: [],
    };
    const puffs = 4 + Math.floor(rand() * 4);
    for (let p = 0; p < puffs; p += 1) {
      base.puffs.push({
        dx: (rand() - 0.5) * 460,
        dy: (rand() - 0.5) * 70,
        dz: (rand() - 0.5) * 320,
        radius: 90 + rand() * 150,
      });
    }
    clouds.push(base);
  }
  return clouds;
}

// A potassium beacon on the ridge: a landmark you can steer by from anywhere on the map.
export function buildBeacon(terrain) {
  const x = 1250;
  const z = 1900;
  return { x, y: heightAt(terrain, x, z), z, height: 34 };
}

export function createWorld(terrain, options = {}) {
  const missionId = options.mission ?? 'free';
  const rand = mulberry32(0x9e3779b9);
  return {
    terrain,
    mission: missionId,
    sky: skyFor(options.timeOfDay ?? 0.56),
    runway: buildRunway(),
    airfield: { props: buildAirfieldProps(), windsock: { x: 40, z: -232 } },
    rings: buildRings(missionId, terrain),
    trees: buildTrees(terrain, rand),
    clouds: buildClouds(rand),
    beacon: buildBeacon(terrain),
    wind: { direction: 0.7, speed: 3.5 },
    elapsed: 0,
  };
}

// Ring axis, used both for drawing the torus and for judging a pass.
export function ringAxis(ring) {
  return forwardVector(ring.heading, 0);
}

export function ringIsAhead(ring, aircraft) {
  const axis = ringAxis(ring);
  const rel = { x: aircraft.x - ring.x, y: aircraft.y - ring.y, z: aircraft.z - ring.z };
  return rel.x * axis.x + rel.y * axis.y + rel.z * axis.z < 0;
}

export function distancesToRings(world, aircraft) {
  return world.rings.map((ring) => Math.hypot(aircraft.x - ring.x, aircraft.y - ring.y, aircraft.z - ring.z));
}

export function nextRing(world) {
  return world.rings.find((ring) => !ring.passed) ?? null;
}

export { hash2 };
