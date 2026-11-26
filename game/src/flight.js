// The flight model: a light aircraft flown by an arcade model with real consequences. Throttle and
// pitch trade height for speed, a bank turns the nose, the stall takes the nose down, and the only
// way to end a sortie well is to arrive at the runway slowly, level and pointed down the centreline.

import { FLIGHT } from './config.js';
import { clamp, damp, forwardVector, wrapAngle } from './math3d.js';
import { heightAt } from './terrain.js';

export function createAircraft() {
  return {
    x: 0,
    y: 600,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: FLIGHT.cruiseSpeed,
    throttle: 0.7,
    fuel: 100,
    damage: 0,
    engineDamage: 0,
    onGround: false,
    gearDown: false,
    stalled: false,
    crashed: false,
    stopped: false,
    verticalSpeed: 0,
    radarAltitude: 600,
    bankAngle: 0,
    gLoad: 1,
    touchdown: null,
    groundContact: false,
    time: 0,
    overSpeed: 0,
  };
}

export function resetAircraft(aircraft, world, pose = {}) {
  const ground = heightAt(world.terrain, pose.x ?? 0, pose.z ?? 0);
  Object.assign(aircraft, {
    x: pose.x ?? 0,
    y: pose.y ?? ground + 320,
    z: pose.z ?? 0,
    yaw: pose.yaw ?? 0,
    pitch: pose.pitch ?? 0,
    roll: pose.roll ?? 0,
    speed: pose.speed ?? FLIGHT.cruiseSpeed,
    throttle: pose.throttle ?? 0.72,
    fuel: pose.fuel ?? 100,
    damage: 0,
    engineDamage: 0,
    onGround: false,
    gearDown: pose.gearDown ?? false,
    stalled: false,
    crashed: false,
    stopped: false,
    verticalSpeed: 0,
    radarAltitude: pose.y ?? 0 - ground,
    bankAngle: 0,
    gLoad: 1,
    touchdown: null,
    groundContact: false,
    time: 0,
    overSpeed: 0,
  });
  aircraft.radarAltitude = aircraft.y - ground;
  return aircraft;
}

export function aircraftForward(aircraft) {
  return forwardVector(aircraft.yaw, aircraft.pitch);
}

export function aircraftBasis(aircraft) {
  const fwd = forwardVector(aircraft.yaw, aircraft.pitch);
  const right0 = { x: Math.cos(aircraft.yaw), y: 0, z: -Math.sin(aircraft.yaw) };
  // up = forward x right, which is +y for a level aircraft pointing north.
  const up0 = {
    x: fwd.y * right0.z - fwd.z * right0.y,
    y: fwd.z * right0.x - fwd.x * right0.z,
    z: fwd.x * right0.y - fwd.y * right0.x,
  };
  const cr = Math.cos(aircraft.roll);
  const sr = Math.sin(aircraft.roll);
  const right = {
    x: right0.x * cr + up0.x * sr,
    y: right0.y * cr + up0.y * sr,
    z: right0.z * cr + up0.z * sr,
  };
  const up = {
    x: up0.x * cr - right0.x * sr,
    y: up0.y * cr - right0.y * sr,
    z: up0.z * cr - right0.z * sr,
  };
  return { fwd, right, up };
}

function onRunway(world, x, z) {
  const runway = world.runway;
  return Math.abs(x) < runway.halfWidth + 6 && Math.abs(z) < runway.halfLength + 30;
}

// One fixed-step tick. `input` is { pitch, roll, yaw, throttleDelta, brake }.
export function stepAircraft(aircraft, world, input, dt) {
  const events = { crashed: false, touchedDown: false, stalled: false, landed: false, stopped: false, ring: null };
  if (aircraft.crashed) return events;

  aircraft.time += dt;
  const engineAlive = aircraft.fuel > 0 && aircraft.engineDamage < 1;
  aircraft.throttle = clamp(aircraft.throttle + input.throttleDelta * dt, 0, 1);

  const authority = clamp(aircraft.speed / 72, 0.3, 1.15);
  const stallFactor = clamp(aircraft.speed / FLIGHT.stallSpeed, 0.32, 1);
  const control = authority * stallFactor;

  // Attitude: the stick moves the nose, and gravity wins when the wing stops flying.
  aircraft.pitch = clamp(
    aircraft.pitch + input.pitch * FLIGHT.pitchRate * control * dt,
    -FLIGHT.maxPitch,
    FLIGHT.maxPitch,
  );
  aircraft.roll = clamp(
    aircraft.roll + input.roll * FLIGHT.rollRate * control * dt,
    -FLIGHT.maxRoll,
    FLIGHT.maxRoll,
  );
  if (Math.abs(input.roll) < 0.04 && !aircraft.onGround) {
    aircraft.roll *= 1 - damp(0.85, dt);
  }

  aircraft.stalled = aircraft.speed < FLIGHT.stallSpeed && !aircraft.onGround;
  if (aircraft.stalled) {
    aircraft.pitch -= 0.55 * dt;
    aircraft.roll += Math.sin(aircraft.time * 9) * 0.25 * dt;
  }

  // Energy: thrust against drag against the climb. Nose down gains speed, nose up spends it.
  const drag =
    FLIGHT.dragCoefficient * aircraft.speed * aircraft.speed * (1 + Math.abs(aircraft.pitch) * 0.9);
  const thrust = engineAlive ? aircraft.throttle * FLIGHT.maxThrust : 0;
  const climbCost = FLIGHT.gravity * Math.sin(aircraft.pitch);
  const groundFriction = aircraft.onGround ? 0.9 + (input.brake ? FLIGHT.brakeRate : 0) : 0;
  aircraft.speed = clamp(
    aircraft.speed + (thrust - drag - climbCost) * dt - groundFriction * dt,
    0,
    FLIGHT.neverExceed * 1.4,
  );
  aircraft.overSpeed = clamp((aircraft.speed - FLIGHT.neverExceed) / 30, 0, 1);

  // The bank turns the aircraft; the rudder yaws it directly.
  const bankTurn =
    (FLIGHT.gravity / Math.max(aircraft.speed, 24)) * Math.tan(aircraft.roll) * Math.cos(aircraft.pitch) * 1.55;
  aircraft.yaw = wrapAngle(aircraft.yaw + (bankTurn + input.yaw * FLIGHT.rudderRate * control) * dt);
  aircraft.bankAngle = aircraft.roll;

  const fwd = aircraftForward(aircraft);
  let vy = fwd.y * aircraft.speed;
  if (aircraft.stalled) vy -= (FLIGHT.stallSpeed - aircraft.speed) * 1.35;
  aircraft.verticalSpeed = vy;
  aircraft.x += fwd.x * aircraft.speed * dt;
  aircraft.z += fwd.z * aircraft.speed * dt;
  aircraft.y += vy * dt;

  // Fuel burns with power, and only a pilot who trims saves the tank for the last ring.
  if (aircraft.fuel > 0) {
    aircraft.fuel = Math.max(0, aircraft.fuel - (FLIGHT.fuelBurnIdle + aircraft.throttle * FLIGHT.fuelBurnFull) * dt);
  }

  const ground = heightAt(world.terrain, aircraft.x, aircraft.z);
  aircraft.radarAltitude = aircraft.y - ground;
  const sink = vy;
  aircraft.gLoad = 1 + Math.abs(aircraft.pitch) * 1.2 + Math.abs(aircraft.roll) * 0.8;

  if (aircraft.y - FLIGHT.gearHeight <= ground) {
    const overRunway = onRunway(world, aircraft.x, aircraft.z);
    const levelEnough = Math.abs(aircraft.roll) < FLIGHT.touchdownRoll;
    const slowEnough = sink > -FLIGHT.touchdownSink;
    aircraft.groundContact = true;
    if (aircraft.onGround) {
      aircraft.y = ground + FLIGHT.gearHeight;
      aircraft.pitch = clamp(aircraft.pitch, -0.02, 0.16);
      aircraft.roll *= 1 - damp(6, dt);
      if (aircraft.speed > 46 && aircraft.pitch > 0.13) {
        aircraft.onGround = false;
        aircraft.y = ground + FLIGHT.gearHeight + 0.4;
        events.touchedDown = false;
      }
      if (aircraft.speed < 1.2) {
        aircraft.stopped = true;
        events.stopped = true;
      }
    } else if (overRunway && levelEnough && slowEnough) {
      aircraft.onGround = true;
      aircraft.y = ground + FLIGHT.gearHeight;
      aircraft.pitch = clamp(aircraft.pitch, -0.02, 0.2);
      aircraft.roll *= 0.35;
      aircraft.touchdown = {
        sink: Math.abs(sink),
        speed: aircraft.speed,
        lateral: aircraft.x,
        runway: true,
      };
      events.touchedDown = true;
      events.landed = true;
    } else if (slowEnough && levelEnough && aircraft.speed < 80 && !overRunway) {
      // A wheels-up arrival in a field is survivable; a wingtip into a ridge is not.
      aircraft.onGround = true;
      aircraft.y = ground + FLIGHT.gearHeight;
      aircraft.damage = Math.min(1, aircraft.damage + 0.45);
      aircraft.touchdown = { sink: Math.abs(sink), speed: aircraft.speed, lateral: aircraft.x, runway: false };
      events.touchedDown = true;
    } else {
      aircraft.crashed = true;
      aircraft.damage = 1;
      events.crashed = true;
    }
  } else {
    aircraft.onGround = false;
    aircraft.groundContact = false;
  }

  if (aircraft.fuel <= 0 && !engineAlive) {
    // Deadstick: the propeller stops and the glide ratio is all that is left.
    aircraft.throttle = Math.max(0, aircraft.throttle - dt * 0.4);
  }

  return events;
}

// How the arrival reads, for the debrief and the mission grade.
export function rateTouchdown(touchdown) {
  if (!touchdown) return { grade: '—', text: 'no arrival recorded' };
  const { sink, lateral, speed, runway } = touchdown;
  if (!runway) return { grade: 'D', text: 'off the runway' };
  const sinkScore = clamp(1 - sink / FLIGHT.touchdownSink, 0, 1);
  const centreScore = clamp(1 - Math.abs(lateral) / 14, 0, 1);
  const speedScore = clamp(1 - Math.abs(speed - 42) / 30, 0, 1);
  const score = sinkScore * 0.5 + centreScore * 0.3 + speedScore * 0.2;
  if (score > 0.85) return { grade: 'A', text: 'greased it' };
  if (score > 0.65) return { grade: 'B', text: 'firm but tidy' };
  if (score > 0.4) return { grade: 'C', text: 'arrived, barely' };
  return { grade: 'D', text: 'that will need a new gear leg' };
}

export function stallWarning(aircraft) {
  return !aircraft.onGround && aircraft.speed < FLIGHT.stallSpeed + 9;
}

export function terrainWarning(aircraft, world) {
  if (aircraft.onGround) return false;
  const ahead = 6 * aircraft.speed * 0.55;
  const groundAhead = heightAt(
    world.terrain,
    aircraft.x + Math.sin(aircraft.yaw) * ahead,
    aircraft.z + Math.cos(aircraft.yaw) * ahead,
  );
  return aircraft.y - groundAhead < 55 && aircraft.verticalSpeed < 2;
}
