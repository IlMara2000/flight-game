// Scene assembly: everything that has a place in the world is projected here and put in one list
// sorted back to front, so a ridge hides the runway behind it and a tree hides the ring it stands in.

import { COLOURS, VIEW, WORLD } from './config.js';
import { project, projectPolygon } from './camera.js';
import { drawAircraft, drawAircraftShadow } from './aircraft.js';
import { heightAt } from './terrain.js';
import { clamp, hash2, smoothstep } from './math3d.js';

export function createScene(camera) {
  const scene = {
    camera,
    items: [],
    project: (cam, point) => project(cam, point),
    projectPolygon: (cam, points) => projectPolygon(cam, points),
  };

  scene.reset = () => {
    scene.items.length = 0;
  };

  scene.pushPolygon = (projected, fill, stroke = null, lineWidth = 0, depth = projected.depth) => {
    if (!fill && !stroke) return;
    if (!Number.isFinite(projected.points[0].x)) return;
    scene.items.push({ kind: 'poly', depth, projected, fill, stroke, lineWidth });
  };

  scene.pushDot = (point, radius, fill, depth = point.depth, glow = 0) => {
    if (!point.visible || radius < 0.2) return;
    scene.items.push({ kind: 'dot', depth, x: point.x, y: point.y, radius, fill, glow });
  };

  // A translucent disc from world-space rim points: the propeller, and the shadow of clouds.
  scene.pushDisc = (cam, centre, rimPoints, fill, strokeWidth = 0, stroke = null) => {
    const pts = rimPoints.map((p) => project(cam, p));
    if (pts.some((p) => !p.visible)) return;
    scene.items.push({
      kind: 'disc',
      depth: centre.depth,
      pts: pts.map((p) => [p.x, p.y]),
      fill,
      stroke,
      strokeWidth,
    });
  };

  scene.pushTree = (point, heightPx, tint) => {
    if (!point.visible || heightPx < 1.5) return;
    scene.items.push({ kind: 'tree', depth: point.depth, x: point.x, y: point.y, heightPx, tint });
  };

  scene.pushPuff = (point, radius, warmth) => {
    if (!point.visible) return;
    scene.items.push({ kind: 'puff', depth: point.depth, x: point.x, y: point.y, radius, warmth });
  };

  return scene;
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function css(colour, alpha = 1) {
  return alpha >= 1
    ? `rgb(${Math.round(colour[0])},${Math.round(colour[1])},${Math.round(colour[2])})`
    : `rgba(${Math.round(colour[0])},${Math.round(colour[1])},${Math.round(colour[2])},${alpha.toFixed(3)})`;
}

// Height, slope and a little noise pick the band: water, shore, grass, forest, rock, snow.
export function terrainColour(height, normal, x, z) {
  const grain = (hash2(Math.floor(x / 96), Math.floor(z / 96)) - 0.5) * 14;
  if (height < WORLD.seaLevel) {
    const depth = smoothstep(WORLD.seaLevel - 90, WORLD.seaLevel, height);
    return mix([24, 52, 70], COLOURS.water, depth * 0.7);
  }
  if (height < WORLD.seaLevel + 7) {
    const t = smoothstep(WORLD.seaLevel, WORLD.seaLevel + 7, height);
    return mix([176, 168, 138], COLOURS.sand, t);
  }
  const grassT = smoothstep(70, 340, height);
  let colour = mix(COLOURS.grassLow, COLOURS.grassHigh, grassT);
  // Fields: broad patches that lean yellow or green, so a hillside is not one flat green.
  const patch = hash2(Math.floor(x / 380), Math.floor(z / 380));
  colour = [
    colour[0] * (0.92 + patch * 0.22),
    colour[1] * (0.94 + patch * 0.12),
    colour[2] * (0.9 + (1 - patch) * 0.16),
  ];
  const rockT = smoothstep(0.28, 0.55, 1 - normal.y) + smoothstep(420, 760, height) * 0.85;
  colour = mix(colour, COLOURS.rock, clamp(rockT, 0, 1));
  const snowT = smoothstep(760, 940, height) * (normal.y > 0.55 ? 1 : 0.45);
  colour = mix(colour, COLOURS.snow, clamp(snowT, 0, 1));
  return [colour[0] + grain, colour[1] + grain, colour[2] + grain * 0.6];
}

function shade(colour, normal, sky) {
  const lambert = Math.max(0, normal.x * sky.sunDir.x + normal.y * sky.sunDir.y + normal.z * sky.sunDir.z);
  const k = 0.48 + lambert * 0.66;
  // Low sun warms the lit faces; slopes turned away from it pick up the blue of the sky instead.
  const warmth = 0.2 * clamp(sky.low, 0, 1) * lambert;
  const cool = (1 - clamp(lambert * 1.6, 0, 1)) * 0.34;
  return [
    colour[0] * (k + warmth) - cool * 10,
    colour[1] * (k + warmth * 0.35) + cool * 3,
    colour[2] * (k - warmth * 0.55) + cool * 30,
  ];
}

function fog(colour, distance, sky) {
  const t = clamp(1 - Math.exp(-distance / 3200), 0, 0.9);
  return mix(colour, sky.haze, t * 0.7);
}

// The terrain is walked in rings: fine cells under the aircraft, coarse ones to the horizon.
// Coarse bands are pushed a hair further away so a big far cell can never paint over the ridge in
// front of it: a painter's algorithm needs that promise from the geometry it is given.
const BANDS = [
  { inner: 0, outer: 420, step: 1, bias: 0.998 },
  { inner: 420, outer: 1300, step: 3, bias: 1 },
  { inner: 1300, outer: 2600, step: 6, bias: 1.004 },
  { inner: 2600, outer: 4800, step: 12, bias: 1.01 },
  { inner: 4800, outer: 9000, step: 24, bias: 1.02 },
];

function buildTerrain(scene, camera, world) {
  const terrain = world.terrain;
  const stride = terrain.n + 1;
  const cell = terrain.cell;

  for (const band of BANDS) {
    const reach = Math.ceil(band.outer / cell) + band.step;
    // Snap each band to its own step on the world grid. Without this the whole mesh shifts by one
    // cell every time the camera crosses a cell, and the hills crawl under a fixed camera.
    const camI = Math.floor((camera.x + terrain.half) / cell / band.step) * band.step;
    const camJ = Math.floor((camera.z + terrain.half) / cell / band.step) * band.step;
    for (let j = camJ - reach; j <= camJ + reach; j += band.step) {
      if (j < 0 || j >= terrain.n) continue;
      for (let i = camI - reach; i <= camI + reach; i += band.step) {
        if (i < 0 || i >= terrain.n) continue;
        const x0 = i * cell - terrain.half;
        const z0 = j * cell - terrain.half;
        const x1 = x0 + cell * band.step;
        const z1 = z0 + cell * band.step;
        const cx = (x0 + x1) * 0.5;
        const cz = (z0 + z1) * 0.5;
        const distance = Math.hypot(cx - camera.x, cz - camera.z);
        if (distance < band.inner || distance > band.outer) continue;
        // Behind the camera: cheap reject before projecting four points.
        const depth =
          (cx - camera.x) * camera.basis.fwd.x + (cz - camera.z) * camera.basis.fwd.z;
        if (depth < -cell * band.step * 2) continue;

        const h00 = terrain.heights[j * stride + i];
        const h10 = terrain.heights[j * stride + Math.min(i + band.step, terrain.n)];
        const h01 = terrain.heights[Math.min(j + band.step, terrain.n) * stride + i];
        const h11 = terrain.heights[Math.min(j + band.step, terrain.n) * stride + Math.min(i + band.step, terrain.n)];
        const average = (h00 + h10 + h01 + h11) * 0.25;
        const normal = {
          x: (h00 + h01 - h10 - h11) / (2 * cell * band.step),
          y: 1,
          z: (h00 + h10 - h01 - h11) / (2 * cell * band.step),
        };
        const nlen = Math.hypot(normal.x, normal.y, normal.z);
        normal.x /= nlen;
        normal.y /= nlen;
        normal.z /= nlen;

        // Grow every cell a little: bands use different cell sizes, and this closes the cracks
        // between them so no sky shows through a hillside.
        const grow = 1.04;
        const ex0 = cx + (x0 - cx) * grow;
        const ex1 = cx + (x1 - cx) * grow;
        const ez0 = cz + (z0 - cz) * grow;
        const ez1 = cz + (z1 - cz) * grow;
        const projected = projectPolygon(camera, [
          { x: ex0, y: h00, z: ez0 },
          { x: ex1, y: h10, z: ez0 },
          { x: ex1, y: h11, z: ez1 },
          { x: ex0, y: h01, z: ez1 },
        ]);
        if (!projected) continue;
        const cellDepth = projected.depth * band.bias;
        if (average < WORLD.seaLevel) {
          // Water: darker with depth, with a broad sun glint toward the light.
          const lightAngle = Math.atan2(world.sky.sunDir.x, world.sky.sunDir.z);
          const glint = clamp(1 - Math.abs(camera.yaw - lightAngle) / 1.4, 0, 1);
          const base = terrainColour(average, normal, cx, cz);
          const lit = [base[0] + glint * 24, base[1] + glint * 28, base[2] + glint * 30];
          scene.pushPolygon(projected, css(fog(shade(lit, normal, world.sky), distance, world.sky)), null, 0, cellDepth);
        } else {
          const colour = shade(terrainColour(average, normal, cx, cz), normal, world.sky);
          scene.pushPolygon(projected, css(fog(colour, distance, world.sky)), null, 0, cellDepth);
        }
      }
    }
  }
}

// Runway paint, approach lighting and the field: flat quads lifted a hand's width off the plateau.
function buildAirfield(scene, camera, world) {
  const runway = world.runway;
  const y = WORLD.airfieldHeight + 0.18;
  // Paint on a flat field has no depth of its own, so it is laid in short slices and biased a hair
  // toward the camera: that keeps a 1.3 km runway in front of the grass it sits on.
  const quad = (x0, z0, x1, z1, colour, lift = 0, bias = 0.99) => {
    const slices = Math.max(1, Math.ceil(Math.abs(z1 - z0) / 110));
    for (let s = 0; s < slices; s += 1) {
      const za = z0 + ((z1 - z0) * s) / slices;
      const zb = z0 + ((z1 - z0) * (s + 1)) / slices;
      const projected = projectPolygon(camera, [
        { x: x0, y: y + lift, z: za },
        { x: x1, y: y + lift, z: za },
        { x: x1, y: y + lift, z: zb },
        { x: x0, y: y + lift, z: zb },
      ]);
      if (!projected) continue;
      const distance = Math.hypot((x0 + x1) / 2 - camera.x, (za + zb) / 2 - camera.z);
      scene.pushPolygon(projected, css(fog(colour, distance, world.sky)), null, 0, projected.depth * bias);
    }
  };

  // Mown grass in wide stripes, the way a real field is cut, so the plateau is not a green slab.
  for (let i = 0; i < 18; i += 1) {
    const z0 = -runway.halfLength - 900 + i * 190;
    const tone = i % 2 === 0 ? [92, 112, 74] : [102, 122, 82];
    quad(-1200, z0, 1200, z0 + 190, tone, -0.03, 0.995);
  }
  // Shoulders, then the runway itself.
  quad(-runway.halfWidth - 9, -runway.halfLength - 50, runway.halfWidth + 9, runway.halfLength + 50, [74, 76, 78], 0.01, 0.99);
  quad(-runway.halfWidth, -runway.halfLength, runway.halfWidth, runway.halfLength, [92, 94, 96], 0.02, 0.985);
  // Edge lines: the first thing that reads as a runway from the air.
  for (const side of [-1, 1]) {
    quad(side * (runway.halfWidth - 2), -runway.halfLength, side * (runway.halfWidth - 0.4), runway.halfLength, [238, 236, 226], 0.05, 0.982);
  }

  // Centreline dashes: 30 m of paint, 20 m of gap.
  for (let z = -runway.halfLength + 60; z < runway.halfLength - 60; z += 50) {
    quad(-1, z, 1, z + 30, [244, 242, 232], 0.05, 0.982);
  }
  // Threshold piano keys and the aiming point, the two marks a pilot looks for on final.
  for (let i = 0; i < 8; i += 1) {
    const x = -runway.halfWidth + 6 + i * 5.4;
    quad(x, -runway.halfLength + 8, x + 3.4, -runway.halfLength + 42, [246, 244, 234], 0.05, 0.982);
    quad(x, runway.halfLength - 42, x + 3.4, runway.halfLength - 8, [246, 244, 234], 0.05, 0.982);
  }
  for (const side of [-1, 1]) {
    quad(side * 8 - 2.4, -runway.halfLength + 170, side * 8 + 2.4, -runway.halfLength + 240, [246, 244, 234], 0.05, 0.982);
    quad(side * 8 - 2.4, runway.halfLength - 240, side * 8 + 2.4, runway.halfLength - 170, [246, 244, 234], 0.05, 0.982);
  }
  // Touchdown zone blocks.
  for (let k = 1; k <= 3; k += 1) {
    for (const side of [-1, 1]) {
      const z = -runway.halfLength + 120 + k * 150;
      quad(side * 12 - 3.2, z, side * 12 + 3.2, z + 34, [238, 236, 226], 0.05, 0.982);
    }
  }
  // Taxiway to the apron.
  quad(-runway.halfWidth - 120, 30, -runway.halfWidth, 70, [76, 78, 80], 0.03, 0.986);

  // Edge lights, approach lights and the PAPI: bright points that read from the air.
  for (const light of runway.lights) {
    const point = project(camera, { x: light.x, y: y + 1.2, z: light.z });
    scene.pushDot(point, Math.max(0.9, 0.5 * point.scale), 'rgba(255, 240, 200, 0.9)', point.depth, 1);
  }
  for (const light of runway.approach) {
    const point = project(camera, { x: light.x, y: y + 1.1, z: light.z });
    scene.pushDot(point, Math.max(0.8, 0.28 * point.scale), 'rgba(226, 244, 255, 0.85)', point.depth, 1);
  }
  for (const papi of runway.papi) {
    const point = project(camera, { x: papi.x, y: y + 1.4, z: papi.z });
    const colour = papi.side < 2 ? 'rgba(255, 120, 96, 0.95)' : 'rgba(255, 250, 226, 0.95)';
    scene.pushDot(point, Math.max(1.1, 0.7 * point.scale), colour, point.depth, 1);
  }
}

function buildProps(scene, camera, world) {
  for (const prop of world.airfield.props) {
    if (prop.kind === 'mast') {
      const top = project(camera, { x: prop.x, y: prop.y + prop.h, z: prop.z });
      const base = project(camera, { x: prop.x, y: prop.y, z: prop.z });
      scene.pushPolygon(
        {
          depth: top.depth,
          points: [
            { x: base.x - 0.6, y: base.y },
            { x: base.x + 0.6, y: base.y },
            { x: top.x + 0.5, y: top.y },
            { x: top.x - 0.5, y: top.y },
          ],
        },
        'rgba(214,220,214,0.9)',
        null,
        0,
        top.depth,
      );
      scene.pushDot(top, Math.max(1.4, top.scale * 1.2), 'rgba(255, 186, 120, 0.95)', top.depth, 2);
      continue;
    }
    const halfW = prop.w / 2;
    const halfD = prop.d / 2;
    const corners = [
      { x: prop.x - halfW, z: prop.z - halfD },
      { x: prop.x + halfW, z: prop.z - halfD },
      { x: prop.x + halfW, z: prop.z + halfD },
      { x: prop.x - halfW, z: prop.z + halfD },
    ];
    const topY = prop.y + prop.h;
    const topPoly = projectPolygon(
      camera,
      corners.map((c) => ({ x: c.x, y: topY, z: c.z })),
    );
    if (!topPoly) continue;
    const roof = prop.glass ? [196, 214, 222] : [148, 148, 146];
    scene.pushPolygon(topPoly, css(fog(shade(roof, { x: 0, y: 1, z: 0 }, world.sky), topPoly.depth, world.sky)), null, 0, topPoly.depth);
    // Two walls facing the camera are enough for a box read from the air.
    for (let side = 0; side < 4; side += 1) {
      const a = corners[side];
      const b = corners[(side + 1) % 4];
      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2;
      const facing = (midX - prop.x) * (camera.x - prop.x) + (midZ - prop.z) * (camera.z - prop.z);
      if (facing <= 0) continue;
      const wall = projectPolygon(camera, [
        { x: a.x, y: prop.y, z: a.z },
        { x: b.x, y: prop.y, z: b.z },
        { x: b.x, y: topY, z: b.z },
        { x: a.x, y: topY, z: a.z },
      ]);
      if (!wall) continue;
      const normal = { x: midX - prop.x, y: 0, z: midZ - prop.z };
      const nlen = Math.hypot(normal.x, normal.z) || 1;
      const shaded = shade(prop.colour, { x: normal.x / nlen, y: 0.25, z: normal.z / nlen }, world.sky);
      scene.pushPolygon(wall, css(fog(shaded, wall.depth, world.sky)), null, 0, wall.depth);
    }
    if (prop.glass) {
      // Lit cab windows.
      for (let i = 0; i < 4; i += 1) {
        const point = project(camera, { x: prop.x - 5 + i * 3.4, y: topY - 3, z: prop.z + halfD + 0.5 });
        scene.pushDot(point, Math.max(1.6, point.scale * 1.8), 'rgba(255, 226, 160, 0.85)', point.depth, 2);
      }
    }
  }
}

function buildTrees(scene, camera, world) {
  for (const tree of world.trees) {
    const distance = Math.hypot(tree.x - camera.x, tree.z - camera.z);
    if (distance > 3000) continue;
    if (distance > 1100 && hash2(Math.floor(tree.x), Math.floor(tree.z)) > 0.7) continue;
    const base = project(camera, { x: tree.x, y: tree.y, z: tree.z });
    if (!base.visible) continue;
    const heightPx = (tree.size / base.depth) * camera.focal;
    if (heightPx < 1.4) continue;
    scene.pushTree(base, heightPx, tree.tint);
  }
}

function buildClouds(scene, camera, world) {
  for (const cloud of world.clouds) {
    for (const puff of cloud.puffs) {
      const point = project(camera, { x: cloud.x + puff.dx, y: cloud.y + puff.dy, z: cloud.z + puff.dz });
      if (!point.visible) continue;
      const radius = (puff.radius / point.depth) * camera.focal;
      if (radius < 2) continue;
      scene.pushPuff(point, radius, world.sky.low);
    }
  }
}

function buildRings(scene, camera, world, activeIndex) {
  for (const ring of world.rings) {
    const centre = project(camera, { x: ring.x, y: ring.y, z: ring.z });
    if (!centre.visible && centre.depth < -80) continue;
    const isActive = ring.index === activeIndex;
    if (!isActive && Math.hypot(ring.x - camera.x, ring.z - camera.z) > 1500) continue;
    const isNext = ring.index === activeIndex;
    const dim = ring.passed ? 0.18 : isNext ? 1 : 0.4;
    const right = { x: Math.cos(ring.heading), y: 0, z: -Math.sin(ring.heading) };
    const up = { x: 0, y: 1, z: 0 };
    const segments = 22;
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const outer = ring.radius;
      const inner = ring.radius - 2.6;
      const p = (angle, radius) => ({
        x: ring.x + right.x * Math.cos(angle) * radius + up.x * Math.sin(angle) * radius,
        y: ring.y + Math.cos(angle) * 0 + Math.sin(angle) * radius,
        z: ring.z + right.z * Math.cos(angle) * radius + up.z * Math.sin(angle) * radius,
      });
      const quad = projectPolygon(camera, [p(a0, outer), p(a1, outer), p(a1, inner), p(a0, inner)]);
      if (!quad) continue;
      const lit = isNext ? 1 : 0.5;
      const base = isNext ? [124, 232, 255] : [150, 206, 214];
      const alpha = dim * (isNext ? 0.9 : 0.35);
      scene.pushPolygon(
        quad,
        `rgba(${Math.round(base[0] * lit + 40)},${Math.round(base[1] * lit + 30)},${Math.round(base[2] * lit + 20)},${alpha.toFixed(2)})`,
        isNext ? 'rgba(212, 250, 255, 0.9)' : 'rgba(200, 228, 232, 0.5)',
        isNext ? 1.2 : 0.6,
        quad.depth,
      );
    }

  }
}

function buildBeacon(scene, camera, world) {
  // A lattice mast on the ridge with one red obstruction light: something to steer by, never a sun.
  const beacon = world.beacon;
  const top = project(camera, { x: beacon.x, y: beacon.y + beacon.height, z: beacon.z });
  const base = project(camera, { x: beacon.x, y: beacon.y, z: beacon.z });
  if (!top.visible) return;
  const width = Math.max(0.6, (1.6 / Math.max(top.depth, 1)) * camera.focal);
  scene.pushPolygon(
    {
      depth: top.depth,
      points: [
        { x: base.x - width, y: base.y },
        { x: base.x + width, y: base.y },
        { x: top.x + width * 0.45, y: top.y },
        { x: top.x - width * 0.45, y: top.y },
      ],
    },
    'rgba(186, 196, 192, 0.8)',
    null,
    0,
    top.depth,
  );
  scene.pushDot(top, Math.max(0.7, width * 0.8), 'rgba(255, 120, 96, 0.9)', top.depth, 0);
}

export function buildScene(scene, camera, world, aircraft, view) {
  scene.reset();
  buildTerrain(scene, camera, world);
  buildAirfield(scene, camera, world);
  buildProps(scene, camera, world);
  buildClouds(scene, camera, world);
  buildRings(scene, camera, world, aircraft.nextRingIndex ?? -1);
  buildBeacon(scene, camera, world);
  buildTrees(scene, camera, world);
  drawAircraftShadow(scene, camera, aircraft);
  if (view !== 'cockpit') drawAircraft(scene, camera, aircraft, world.sky);
  return scene;
}

export { VIEW };
