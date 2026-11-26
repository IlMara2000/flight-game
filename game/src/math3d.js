// Small vector and angle helpers. Plain objects, no allocation-free tricks: the sim runs at a
// few thousand points a frame and reads better when each line says what it means.

export const TAU = Math.PI * 2;

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Frame-rate independent easing: fraction of the way to move this frame.
export function damp(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

export function wrapAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

// Shortest signed difference from a to b, in (-pi, pi].
export function angleDelta(a, b) {
  return wrapAngle(b - a);
}

export function vec(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function scale(a, k) {
  return { x: a.x * k, y: a.y * k, z: a.z * k };
}

export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function length(a) {
  return Math.hypot(a.x, a.y, a.z);
}

export function normalize(a) {
  const len = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// Unit forward vector for a heading and pitch, in a y-up world with +z to the north.
export function forwardVector(yaw, pitch) {
  const cp = Math.cos(pitch);
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
}

// Right-hand vector for a heading: +x is east, so a heading of 0 has right = +x.
export function rightVector(yaw) {
  return { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
}

export function upVector(yaw, pitch, roll) {
  const fwd = forwardVector(yaw, pitch);
  const right = rightVector(yaw);
  // Lift the right vector by the roll and take the cross product: up = right x forward.
  const rolledRight = {
    x: right.x * Math.cos(roll) + fwd.x * Math.sin(roll),
    y: fwd.y * Math.sin(roll),
    z: right.z * Math.cos(roll) + fwd.z * Math.sin(roll),
  };
  return normalize(cross(fwd, rolledRight));
}

// Deterministic PRNG: the same seed draws the same world on every run.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(ix, iy) {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function noise2(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

export function fbm(x, y, octaves = 4) {
  let total = 0;
  let amplitude = 1;
  let normalisation = 0;
  for (let i = 0; i < octaves; i += 1) {
    total += noise2(x, y) * amplitude;
    normalisation += amplitude;
    amplitude *= 0.5;
    x *= 2.03;
    y *= 1.97;
  }
  return total / normalisation;
}

// Ridged noise makes mountain crests instead of soft dunes.
export function ridged(x, y, octaves = 3) {
  let total = 0;
  let amplitude = 1;
  let normalisation = 0;
  for (let i = 0; i < octaves; i += 1) {
    const n = 1 - Math.abs(noise2(x, y) * 2 - 1);
    total += n * n * amplitude;
    normalisation += amplitude;
    amplitude *= 0.5;
    x *= 2.11;
    y *= 2.07;
  }
  return total / normalisation;
}
