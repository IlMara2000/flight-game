// Cameras and projection. A camera is a point and a basis; project() is the only place that turns
// a world point into a pixel, so terrain, props, rings and the aircraft all share one perspective.

import { VIEW } from './config.js';
import { angleDelta, clamp, damp, forwardVector } from './math3d.js';
import { aircraftBasis } from './flight.js';

export function createCamera() {
  return {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: VIEW.fov,
    focal: 1,
    width: 1280,
    height: 720,
    basis: { fwd: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } },
    speedBlur: 0,
  };
}

export function setCameraViewport(camera, width, height) {
  camera.width = width;
  camera.height = height;
  camera.focal = (0.5 * width) / Math.tan(camera.fov / 2);
}

function refreshBasis(camera) {
  const fwd = forwardVector(camera.yaw, camera.pitch);
  const right0 = { x: Math.cos(camera.yaw), y: 0, z: -Math.sin(camera.yaw) };
  const up0 = {
    x: fwd.y * right0.z - fwd.z * right0.y,
    y: fwd.z * right0.x - fwd.x * right0.z,
    z: fwd.x * right0.y - fwd.y * right0.x,
  };
  const cr = Math.cos(camera.roll);
  const sr = Math.sin(camera.roll);
  camera.basis = {
    fwd,
    right: {
      x: right0.x * cr + up0.x * sr,
      y: right0.y * cr + up0.y * sr,
      z: right0.z * cr + up0.z * sr,
    },
    up: {
      x: up0.x * cr - right0.x * sr,
      y: up0.y * cr - right0.y * sr,
      z: up0.z * cr - right0.z * sr,
    },
  };
  return camera.basis;
}

// World point to screen: { x, y, depth, visible }. depth is along the view axis, in metres.
export function project(camera, point) {
  const b = camera.basis;
  const rx = point.x - camera.x;
  const ry = point.y - camera.y;
  const rz = point.z - camera.z;
  const depth = rx * b.fwd.x + ry * b.fwd.y + rz * b.fwd.z;
  const sx = rx * b.right.x + ry * b.right.y + rz * b.right.z;
  const sy = rx * b.up.x + ry * b.up.y + rz * b.up.z;
  const inv = 1 / Math.max(depth, 0.001);
  return {
    x: camera.width * 0.5 + sx * inv * camera.focal,
    y: camera.height * 0.5 - sy * inv * camera.focal,
    depth,
    visible: depth > VIEW.near,
    scale: inv * camera.focal,
  };
}

export function horizonPoint(camera) {
  return project(camera, {
    x: camera.x + Math.sin(camera.yaw) * 12000,
    y: camera.y,
    z: camera.z + Math.cos(camera.yaw) * 12000,
  });
}

// Chase camera: sits behind and above, and follows the aircraft's attitude slowly enough that the
// plane stays in frame while it rolls, but never so slowly that the pilot fights the horizon.
export function placeChaseCamera(camera, aircraft, dt, options = {}) {
  const distance = options.distance ?? VIEW.chaseDistance;
  const height = options.height ?? VIEW.chaseHeight;
  const snap = options.snap ?? false;
  // A small yaw offset swings the camera off the tail into a three-quarter view, which shows the
  // aircraft's flank in stills without changing how it flies.
  const offset = options.yawOffset ?? 0;
  const desiredYaw = aircraft.yaw + offset;
  // Look down along the line from the camera to the aircraft, a little further so the horizon sits
  // high in frame and the ground fills the view the way a chase camera should.
  const droop = Math.atan2(height, distance);
  const desiredPitch = aircraft.pitch * 0.5 - droop * 0.62;
  const desiredRoll = aircraft.roll * 0.34;

  const k = snap ? 1 : damp(options.lag ?? VIEW.chaseLag, dt);
  camera.yaw += angleDelta(camera.yaw, desiredYaw) * k;
  camera.pitch += (desiredPitch - camera.pitch) * (snap ? 1 : damp(2.6, dt));
  camera.roll += (desiredRoll - camera.roll) * (snap ? 1 : damp(2.2, dt));

  // Rigid mount behind the airframe, then the smoothing above moves the look, not the mount: the
  // aircraft never slides out of frame when the camera is still catching up to a roll.
  const mount = forwardVector(aircraft.yaw + offset, aircraft.pitch * 0.6);
  camera.x = aircraft.x - mount.x * distance;
  camera.z = aircraft.z - mount.z * distance;
  camera.y = aircraft.y - mount.y * distance + height;
  camera.fov = VIEW.fov + clamp((aircraft.speed - 100) / 320, -0.03, 0.1);
  camera.speedBlur = clamp((aircraft.speed - 110) / 80, 0, 1);
  refreshBasis(camera);
  return camera;
}

// Cockpit camera: eye height under the canopy, locked to the airframe.
export function placeCockpitCamera(camera, aircraft, dt, snap = false) {
  const b = aircraftBasis(aircraft);
  camera.yaw = aircraft.yaw;
  camera.pitch = aircraft.pitch;
  camera.roll = aircraft.roll;
  camera.x = aircraft.x + b.up.x * 0.92 + b.fwd.x * 2.1;
  camera.y = aircraft.y + b.up.y * 0.92 + b.fwd.y * 2.1;
  camera.z = aircraft.z + b.up.z * 0.92 + b.fwd.z * 2.1;
  camera.speedBlur = clamp((aircraft.speed - 100) / 90, 0, 1);
  refreshBasis(camera);
  return camera;
}

// Project a polygon, returning null when any vertex is behind the near plane: the terrain is made
// of small cells, so clipping a cell whole costs nothing visible.
export function projectPolygon(camera, points) {
  const out = [];
  let depth = 0;
  for (const point of points) {
    const p = project(camera, point);
    if (!p.visible) return null;
    out.push(p);
    depth += p.depth;
  }
  return { points: out, depth: depth / points.length };
}

export function onScreen(camera, point, margin = 260) {
  const p = project(camera, point);
  return p.visible && p.x > -margin && p.x < camera.width + margin && p.y > -margin && p.y < camera.height + margin;
}
