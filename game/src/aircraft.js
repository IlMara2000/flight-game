// The aircraft: a low-wing single-engine tourer built from flat-shaded polygons — fuselage, wing
// panels with real thickness, struts, tail, canopy and a spinner — drawn through the same projection
// as the world, so it rolls, climbs and slips behind a ridge like everything else.

import { aircraftBasis } from './flight.js';

const BODY = [238, 232, 218];
const BELLY = [186, 182, 170];
const ACCENT = [188, 74, 52];
const ACCENT_DARK = [140, 52, 38];
const GLASS = [46, 66, 80];
const METAL = [122, 126, 130];
const TYRE = [26, 28, 30];

// A hexagonal profile, repeated along the fuselage: six long faces per station pair read as a body.
const PROFILE = [
  [0, 1],
  [0.8, 0.6],
  [0.96, 0.0],
  [0.72, -0.62],
  [0, -0.96],
  [-0.72, -0.62],
  [-0.96, 0.0],
  [-0.8, 0.6],
];

const STATIONS = [
  { z: 4.5, hw: 0.12, hy: 0.14, y: 0.08 },
  { z: 3.2, hw: 0.5, hy: 0.44, y: 0.02 },
  { z: 1.4, hw: 0.78, hy: 0.7, y: 0.04 },
  { z: -0.4, hw: 0.86, hy: 0.78, y: 0.06 },
  { z: -2.4, hw: 0.62, hy: 0.6, y: 0.16 },
  { z: -4.6, hw: 0.26, hy: 0.32, y: 0.3 },
];

function point(x, y, z) {
  return { x, y, z };
}

function buildFuselage(faces) {
  const sections = STATIONS.map((station) =>
    PROFILE.map(([px, py]) => point(px * station.hw, station.y + py * station.hy, station.z)),
  );
  for (let s = 0; s < sections.length - 1; s += 1) {
    for (let side = 0; side < PROFILE.length; side += 1) {
      const next = (side + 1) % PROFILE.length;
      const a = sections[s][side];
      const b = sections[s][next];
      const c = sections[s + 1][next];
      const d = sections[s + 1][side];
      const top = side <= 1 || side === 7;
      const bottom = side >= 3 && side <= 5;
      let colour = BODY;
      if (bottom) colour = BELLY;
      if (side === 2 || side === 6) colour = [226, 220, 206];
      faces.push({ points: [a, b, c, d], colour, top });
    }
  }
  // A red cheat line down each flank, so the body reads at a distance.
  for (const side of [-1, 1]) {
    faces.push({
      points: [
        point(side * 0.79, 0.08, 3.1),
        point(side * 0.88, 0.08, 1.2),
        point(side * 0.68, 0.08, -2.2),
        point(side * 0.6, 0.08, 3.0),
      ],
      colour: ACCENT,
      twoSided: true,
    });
  }
}

function buildWings(faces) {
  for (const side of [-1, 1]) {
    const xRoot = side * 0.72;
    const xTip = side * 5.5;
    const yRoot = -0.34;
    const yTip = 0.04;
    const rootFront = 1.5;
    const rootBack = -1.15;
    const tipFront = 0.7;
    const tipBack = -0.62;
    const t = 0.17;

    const panel = (dy) => [
      point(xRoot, yRoot + dy, rootFront),
      point(xTip, yTip + dy, tipFront),
      point(xTip, yTip + dy, tipBack),
      point(xRoot, yRoot + dy, rootBack),
    ];
    const topFace = panel(t);
    const bottomFace = panel(-t);
    faces.push({ points: topFace, colour: [244, 240, 230] });
    faces.push({ points: bottomFace, colour: [196, 192, 182], flip: true });
    faces.push({ points: [topFace[0], topFace[1], bottomFace[1], bottomFace[0]], colour: [232, 228, 216] });
    faces.push({ points: [topFace[3], topFace[2], bottomFace[2], bottomFace[3]], colour: [206, 202, 192] });
    // Wingtip cap in the accent colour.
    faces.push({
      points: [topFace[1], bottomFace[1], bottomFace[2], topFace[2]],
      colour: ACCENT,
      twoSided: true,
    });
    // Strut from the fuselage belly out to mid-wing.
    const strut = [
      point(side * 0.78, -0.5, 0.7),
      point(side * 2.9, -0.2, 0.35),
      point(side * 2.9, -0.3, 0.28),
      point(side * 0.78, -0.62, 0.6),
    ];
    faces.push({ points: strut, colour: METAL, twoSided: true });
  }
}

function buildTail(faces) {
  // Horizontal stabiliser: two thin panels.
  for (const side of [-1, 1]) {
    const panel = [
      point(side * 0.18, 0.36, -4.0),
      point(side * 2.05, 0.5, -4.35),
      point(side * 2.05, 0.5, -4.95),
      point(side * 0.18, 0.36, -4.85),
    ];
    faces.push({ points: panel, colour: [236, 232, 220] });
    faces.push({ points: panel.map((p) => point(p.x, p.y - 0.12, p.z)), colour: [188, 184, 174], flip: true });
  }
  // Fin and rudder, with a red tip.
  const fin = [
    point(0, 0.42, -3.6),
    point(0, 2.05, -4.55),
    point(0, 2.0, -5.0),
    point(0, 0.36, -4.9),
  ];
  faces.push({ points: fin, colour: [232, 228, 216], twoSided: true });
  faces.push({
    points: [fin[1], fin[2], point(0, 1.05, -4.9)],
    colour: ACCENT,
    twoSided: true,
  });
}

function buildCanopy(faces) {
  const base = [
    point(0.54, 0.6, 1.7),
    point(0.58, 0.58, 0.1),
    point(0, 0.7, -0.6),
    point(-0.58, 0.58, 0.1),
    point(-0.54, 0.6, 1.7),
  ];
  const ridge = [point(0, 1.18, 1.55), point(0, 1.1, 0.2), point(0, 1.0, -0.55)];
  faces.push({ points: [base[0], base[1], ridge[1], ridge[0]], colour: GLASS, glass: true });
  faces.push({ points: [base[1], base[2], ridge[2], ridge[1]], colour: [38, 56, 70], glass: true });
  faces.push({ points: [base[2], base[3], ridge[2]], colour: [34, 50, 62], glass: true });
  faces.push({ points: [base[3], base[4], ridge[0], ridge[2]], colour: [40, 58, 72], glass: true, flip: true });
  faces.push({ points: [base[4], base[0], ridge[0]], colour: GLASS, glass: true, flip: true });
  // Windscreen frame: a bright edge that catches the sun.
  faces.push({
    points: [base[4], base[0], ridge[0], point(0, 1.02, 1.5)],
    colour: [214, 214, 208],
    twoSided: true,
    frame: true,
  });
}

function buildSpinner(faces) {
  const tip = point(0, 0.1, 5.02);
  const base = [];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    base.push(point(Math.cos(a) * 0.3, 0.1 + Math.sin(a) * 0.3, 4.48));
  }
  for (let i = 0; i < 8; i += 1) {
    faces.push({
      points: [tip, base[i], base[(i + 1) % 8]],
      colour: i % 2 === 0 ? ACCENT : ACCENT_DARK,
      twoSided: true,
    });
  }
}

function buildGear(faces) {
  for (const side of [-1, 1]) {
    const x = side * 1.5;
    faces.push({
      points: [point(x, -0.4, 0.6), point(x, -1.55, 0.3), point(x, -1.55, 0.05), point(x, -0.4, 0.15)],
      colour: METAL,
      twoSided: true,
      gear: true,
    });
    faces.push({
      points: [
        point(x - 0.14, -1.82, 0.42),
        point(x + 0.14, -1.82, 0.42),
        point(x + 0.14, -1.82, -0.42),
        point(x - 0.14, -1.82, -0.42),
      ],
      colour: TYRE,
      gear: true,
    });
  }
}

function buildModel() {
  const faces = [];
  buildFuselage(faces);
  buildWings(faces);
  buildTail(faces);
  buildCanopy(faces);
  buildSpinner(faces);
  buildGear(faces);
  faces.push({ prop: true, radius: 1.55, z: 4.72 });
  return faces;
}

const MODEL = buildModel();

function shade(colour, lambert, ambient) {
  const k = ambient * 0.9 + lambert * 0.8;
  return `rgb(${Math.round(colour[0] * k)},${Math.round(colour[1] * k)},${Math.round(colour[2] * k)})`;
}

// Push the aircraft's faces into the scene list, shaded by the sun in world space.
export function drawAircraft(scene, camera, aircraft, sky) {
  const basis = aircraftBasis(aircraft);
  const sun = sky.sunDir;
  const toWorld = (local) => ({
    x: aircraft.x + basis.right.x * local.x + basis.up.x * local.y + basis.fwd.x * local.z,
    y: aircraft.y + basis.right.y * local.x + basis.up.y * local.y + basis.fwd.y * local.z,
    z: aircraft.z + basis.right.z * local.x + basis.up.z * local.y + basis.fwd.z * local.z,
  });

  for (const face of MODEL) {
    if (face.gear && !aircraft.gearDown) continue;
    if (face.prop) {
      if (!aircraft.propSpinning) continue;
      const centre = toWorld(point(0, 0.1, face.z));
      const centreCam = scene.project(camera, centre);
      if (!centreCam.visible) continue;
      const rim = [];
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        rim.push(toWorld(point(Math.cos(a) * face.radius, 0.1 + Math.sin(a) * face.radius, face.z)));
      }
      scene.pushDisc(camera, centreCam, rim, 'rgba(228, 234, 228, 0.13)', 0, 'rgba(240, 244, 238, 0.16)');
      continue;
    }
    const worldPoints = face.points.map(toWorld);
    const projected = scene.projectPolygon(camera, worldPoints);
    if (!projected) continue;
    const a = worldPoints[0];
    const b = worldPoints[1];
    const c = worldPoints[2] ?? worldPoints[1];
    const normal = {
      x: (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y),
      y: (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z),
      z: (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x),
    };
    const len = Math.hypot(normal.x, normal.y, normal.z) || 1;
    let lambert = (normal.x * sun.x + normal.y * sun.y + normal.z * sun.z) / len;
    lambert = face.twoSided || face.flip ? Math.abs(lambert) : Math.max(0, lambert);
    if (face.flip) lambert *= 0.82;
    const fill = face.glass
      ? shade(face.colour, lambert * 0.5, 0.62)
      : shade(face.colour, lambert, sky.ambient + 0.16);
    scene.pushPolygon(projected, fill, face.frame ? 'rgba(240, 242, 236, 0.5)' : null, face.frame ? 1 : 0, projected.depth);
  }
}

// A soft shadow on the ground under the aircraft, so height above the ground reads at a glance.
export function drawAircraftShadow(scene, camera, aircraft) {
  if (aircraft.onGround) return;
  const altitude = aircraft.radarAltitude;
  if (altitude < 2 || altitude > 280) return;
  const alpha = 0.28 * (1 - altitude / 280);
  const points = [];
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    points.push({
      x: aircraft.x + Math.cos(a) * (5.4 + altitude * 0.03),
      y: aircraft.y - altitude + 0.5,
      z: aircraft.z + Math.sin(a) * (1.6 + altitude * 0.02),
    });
  }
  const projected = scene.projectPolygon(camera, points);
  if (!projected) return;
  scene.pushPolygon(projected, `rgba(16, 28, 24, ${alpha.toFixed(3)})`, null, 0, projected.depth * 0.97);
}
