// The game itself: which sortie is flying, the rings, the clock, the debrief, and the overlays that
// introduce a sortie and read the result back to the pilot.

import { COLOURS, FLIGHT, MISSIONS, SHOTS, WORLD } from './config.js';
import { buildTerrain, heightAt } from './terrain.js';
import { createWorld, nextRing } from './world.js';
import { createAircraft, resetAircraft, stepAircraft, stallWarning, terrainWarning, rateTouchdown } from './flight.js';
import { createCamera, placeChaseCamera, placeCockpitCamera, setCameraViewport } from './camera.js';
import { createScene, buildScene } from './scene.js';
import { drawSky, renderScene, drawVignette, drawMotionStreaks } from './render.js';
import { drawHud } from './hud.js';
import { drawLockup } from './logo.js';
import { createAudio } from './audio.js';
import { clamp, forwardVector } from './math3d.js';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

// The highest ground on a straight leg: a spawn is only safe if the whole run-in clears the hills.
function highestGround(terrain, ax, az, bx, bz, samples = 10) {
  let tallest = -Infinity;
  for (let k = 0; k <= samples; k += 1) {
    const t = k / samples;
    tallest = Math.max(tallest, heightAt(terrain, ax + (bx - ax) * t, az + (bz - az) * t));
  }
  return tallest;
}

function spawnPose(world, missionId) {
  const terrain = world.terrain;
  if (missionId === 'landing') {
    // Long final down the approach valley, high enough that the ground never meets the wheels early.
    const z = -WORLD.runwayLength / 2 - 1650;
    const ground = highestGround(terrain, 0, z, 0, -WORLD.runwayLength / 2);
    return {
      x: 0,
      y: Math.max(WORLD.airfieldHeight + 60, ground + 20),
      z,
      yaw: WORLD.runwayHeading,
      pitch: -0.06,
      speed: 56,
      throttle: 0.22,
      gearDown: true,
    };
  }
  if (world.rings.length) {
    // Start on the run-in to the first gate. A long run-in is preferred, but the spawn must sit at
    // the gate's height, not on top of whatever ridge the line crosses: a start hundreds of metres
    // above gate one is a gate you cannot reach. So the run-in shortens until the ground allows it.
    const ring = world.rings[0];
    const axis = forwardVector(ring.heading, 0);
    const climb = missionId === 'canyon' ? 12 : 26;
    const clearance = missionId === 'canyon' ? 34 : 45;
    const ceiling = ring.y + (missionId === 'canyon' ? 60 : 90);
    let back = missionId === 'canyon' ? 350 : 420;
    let ground = -Infinity;
    for (const length of [back, 300, 240, 180]) {
      back = length;
      ground = highestGround(terrain, ring.x - axis.x * length, ring.z - axis.z * length, ring.x, ring.z);
      if (ground + clearance <= ceiling) break;
    }
    const x = ring.x - axis.x * back;
    const z = ring.z - axis.z * back;
    return {
      x,
      y: Math.max(ring.y + climb, ground + clearance),
      z,
      yaw: ring.heading,
      speed: missionId === 'canyon' ? 88 : 96,
      throttle: 0.82,
    };
  }
  const ground = heightAt(terrain, 0, -1400);
  return { x: 0, y: ground + 330, z: -1400, yaw: 0, speed: 96, throttle: 0.76 };
}

export function createGame(canvas) {
  const terrain = buildTerrain();
  const game = {
    canvas,
    ctx: canvas.getContext('2d', { alpha: false }),
    terrain,
    world: null,
    aircraft: createAircraft(),
    camera: createCamera(),
    scene: null,
    audio: createAudio(),
    state: 'title',
    view: 'chase',
    width: 1280,
    height: 720,
    ui: 1,
    // A coarse pointer means a finger: the keyboard hints make no sense there.
    touch: typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)')?.matches ?? false),
    time: 0,
    clock: 0,
    frozen: false,
    banner: null,
    stall: false,
    terrainWarn: false,
    groundProximity: false,
    prevRingDot: null,
    prevRingIndex: -1,
    result: null,
    lastGrade: null,
    frame: 0,
    pausedFrame: false,
    // Where the title mark leans: tx/ty come from the finger or the pointer, x/y are eased.
    logoAim: { x: 0, y: 0, tx: 0, ty: 0 },
  };

  game.scene = createScene(game.camera);

  game.resize = (width, height) => {
    game.width = width;
    game.height = height;
    game.ui = clamp(Math.min(width / 1280, height / 620), 0.72, 1.5);
    setCameraViewport(game.camera, width, height);
    // A new canvas needs a full frame, even while the flight is held.
    game.pausedFrame = false;
  };

  game.startMission = (missionId, options = {}) => {
    game.world = createWorld(game.terrain, {
      mission: missionId,
      timeOfDay: options.timeOfDay ?? 0.56,
    });
    const pose = spawnPose(game.world, missionId);
    resetAircraft(game.aircraft, game.world, pose);
    game.aircraft.gearDown = pose.gearDown ?? false;
    game.aircraft.nextRingIndex = 0;
    game.aircraft.propSpinning = true;
    game.view = game.view === 'cockpit' ? 'cockpit' : 'chase';
    game.prevRingDot = null;
    game.clock = 0;
    game.state = 'flying';
    game.audio.setPaused(false);
    game.pausedFrame = false;
    game.frozen = false;
    game.result = null;
    game.lastGrade = null;
    game.banner = options.quiet ? null : { until: 5.2, mission: MISSIONS.find((m) => m.id === missionId) };
    if (game.view === 'cockpit') placeCockpitCamera(game.camera, game.aircraft, 0, true);
    else placeChaseCamera(game.camera, game.aircraft, 0, { snap: true });
  };

  // A screenshot is the game's own frame, held still: the pose is placed relative to a gate so the
  // same shot comes out identically on any machine.
  game.loadShot = (name) => {
    const shot = SHOTS[name];
    if (!shot) return false;
    game.startMission(shot.mission, { timeOfDay: shot.timeOfDay, quiet: true });
    const aircraft = game.aircraft;
    const rings = game.world.rings;

    if (name === 'landing') {
      // Short final: 250 m from the threshold, 32 m over the fence, gear down, power back.
      Object.assign(aircraft, {
        x: 0,
        y: WORLD.airfieldHeight + 32,
        z: -WORLD.runwayLength / 2 - 250,
        yaw: 0.015,
        pitch: -0.05,
        roll: 0.02,
        speed: 52,
        throttle: 0.22,
        gearDown: true,
        nextRingIndex: -1,
      });
    } else if (rings.length) {
      // Frame the gate that stands over the highest ground: a ring in front of a ridge reads as a
      // course, a ring in front of open water reads as a mistake.
      const groundUnder = (ring) => heightAt(game.terrain, ring.x, ring.z);
      const ranked = rings
        .map((ring, i) => ({ ring, i, ground: groundUnder(ring) }))
        .filter((entry) => entry.i > 1 && entry.i < rings.length - 1)
        .sort((a, b) => b.ground - a.ground);
      const picked = name === 'ring' ? ranked[Math.min(1, ranked.length - 1)] : ranked[0];
      const index = picked.i;
      const ring = rings[index];
      const axis = forwardVector(ring.heading, 0);
      const back = name === 'ring' ? 92 : name === 'cover' ? 132 : 150;
      const side = name === 'cover' ? -18 : name === 'cockpit' ? 3 : 0;
      aircraft.x = ring.x - axis.x * back + Math.cos(ring.heading) * side;
      aircraft.z = ring.z - axis.z * back - Math.sin(ring.heading) * side;
      aircraft.y = ring.y + (name === 'cockpit' ? 2 : -3);
      aircraft.yaw = ring.heading + (name === 'cover' ? -0.16 : name === 'ring' ? -0.2 : 0.02);
      aircraft.pitch = name === 'cockpit' ? 0.02 : -0.025;
      aircraft.roll = name === 'cover' ? 0.46 : name === 'ring' ? -0.6 : -0.26;
      aircraft.speed = name === 'ring' ? 92 : 102;
      aircraft.throttle = 0.8;
      aircraft.gearDown = false;
      rings.forEach((candidate, i) => {
        candidate.passed = i < index;
      });
      aircraft.nextRingIndex = index;
    }

    game.view = shot.view;
    game.state = 'flying';
    game.frozen = true;
    game.banner = null;
    game.clock = 61.5;
    game.prevRingDot = null;
    const yawOffset = name === 'ring' ? -0.22 : name === 'cover' ? 0.15 : name === 'landing' ? 0.05 : 0;
    if (game.view === 'cockpit') placeCockpitCamera(game.camera, aircraft, 0, true);
    else
      placeChaseCamera(game.camera, aircraft, 0, {
        snap: true,
        yawOffset,
        distance: shot.camera?.distance ?? 30,
        height: shot.camera?.height ?? 6.6,
      });
    return true;
  };

  function passedRing(ring) {
    ring.passed = true;
    game.audio.chime();
    const remaining = game.world.rings.filter((r) => !r.passed).length;
    if (game.world.mission === 'rings') {
      game.aircraft.fuel = Math.min(100, game.aircraft.fuel + 11);
    }
    game.banner = { until: 1.8, flash: 'RING ' + (ring.index + 1) + ' CLEARED', remaining };
    if (remaining === 0) completeMission(`all ${game.world.rings.length} rings`);
  }

  function completeMission(reason) {
    game.state = 'complete';
    game.audio.hush();
    game.result = {
      reason,
      time: game.clock,
      fuel: game.aircraft.fuel,
      grade: game.lastGrade,
    };
  }

  game.update = (dt, input) => {
    game.time += dt;
    game.frame += 1;
    if (game.state === 'title') {
      const aircraft = game.aircraft;
      // A slow orbit behind the title card: the world keeps moving, the pilot is not flying it yet.
      aircraft.yaw += dt * 0.055;
      aircraft.roll = 0.22 + Math.sin(game.time * 0.3) * 0.06;
      aircraft.x += Math.sin(aircraft.yaw) * aircraft.speed * dt;
      aircraft.z += Math.cos(aircraft.yaw) * aircraft.speed * dt;
      const ground = heightAt(game.terrain, aircraft.x, aircraft.z);
      aircraft.y += (ground + 300 - aircraft.y) * dt * 0.5;
      aircraft.pitch = 0.01;
      aircraft.radarAltitude = aircraft.y - ground;
      aircraft.verticalSpeed = 0;
      // The plane keeps flying behind the mark, so the wind and the propeller keep playing, quietly.
      game.audio.update(aircraft, 0.3);
      placeChaseCamera(game.camera, aircraft, dt, { distance: 26, height: 7 });
      return;
    }

    if (game.state === 'title') return;
    if (game.frozen) return;
    if (game.state === 'crashed' || game.state === 'complete') {
      game.camera.speedBlur = 0;
      return;
    }
    if (game.state !== 'flying') {
      // Paused: hold the frame, keep the camera where it is.
      return;
    }

    game.clock += dt;
    if (game.banner && game.time > game.banner.until) game.banner = null;

    const events = stepAircraft(game.aircraft, game.world, input, dt);
    const aircraft = game.aircraft;
    // Levels first, then the events: a crash or the end of a sortie hushes the bed, and nothing later
    // in the tick is allowed to bring it back under the debrief.
    game.audio.update(aircraft);

    if (events.touchedDown) {
      game.audio.thud(events.landed ? 1 : 1.4);
      if (events.landed) {
        game.lastGrade = rateTouchdown(aircraft.touchdown);
      }
    }
    if (events.stopped && game.world.mission === 'landing' && aircraft.onGround) {
      game.lastGrade = rateTouchdown(aircraft.touchdown);
      const runway = game.world.runway;
      const onRunway =
        Math.abs(aircraft.x) < runway.halfWidth + 6 && Math.abs(aircraft.z) < runway.halfLength + 30;
      completeMission(onRunway ? 'runway 36, stopped' : 'rolled off the runway');
    }
    if (events.crashed) {
      game.state = 'crashed';
      game.audio.thud(1.8);
      game.audio.hush();
      game.result = { reason: 'impact', time: game.clock, fuel: aircraft.fuel, grade: null };
    }

    // The next ring: crossing its plane inside its radius counts, so you fly through the gate, not past it.
    const ring = nextRing(game.world);
    aircraft.nextRingIndex = ring ? ring.index : -1;
    if (ring && game.prevRingIndex !== ring.index) {
      // A new gate: the last crossing was measured against a different gate's plane, so measure afresh.
      game.prevRingDot = null;
      game.prevRingIndex = ring.index;
    }
    if (ring && game.state === 'flying') {
      const axis = forwardVector(ring.heading, 0);
      const rel = { x: aircraft.x - ring.x, y: aircraft.y - ring.y, z: aircraft.z - ring.z };
      const along = rel.x * axis.x + rel.y * axis.y + rel.z * axis.z;
      const lateral = Math.sqrt(Math.max(0, rel.x * rel.x + rel.y * rel.y + rel.z * rel.z - along * along));
      const crossed = game.prevRingDot !== null && Math.sign(along) !== Math.sign(game.prevRingDot);
      if (crossed && Math.abs(along) < ring.radius * 2 && lateral < ring.radius * 1.02) passedRing(ring);
      game.prevRingDot = along;
      if (ring.index >= 0) aircraft.nextRingIndex = ring.index;
    }

    game.stall = stallWarning(aircraft);
    game.terrainWarn = terrainWarning(aircraft, game.world);
    game.groundProximity = !aircraft.onGround && aircraft.radarAltitude < 90 && aircraft.verticalSpeed < -6;
    if (game.stall && Math.floor(game.time * 2) % 2 === 0) game.audio.alarm();

    if (game.world.mission === 'rings' && aircraft.fuel <= 0 && game.state === 'flying' && aircraft.radarAltitude < 1.5) {
      game.state = 'complete';
      game.result = { reason: 'out of fuel', time: game.clock, fuel: 0, grade: null };
    }

    if (game.view === 'cockpit') placeCockpitCamera(game.camera, aircraft, dt);
    else placeChaseCamera(game.camera, aircraft, dt);
  };

  function describeTime(seconds) {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${String(Math.floor(seconds % 60)).padStart(2, '0')}s`;
}

function overlayCard(ctx, x, y, width, height, ui, title, subtitle) {
    ctx.save();
    ctx.fillStyle = 'rgba(6, 18, 18, 0.58)';
    ctx.strokeStyle = 'rgba(157, 255, 196, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 8 * ui);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = COLOURS.hud;
    ctx.shadowColor = COLOURS.hud;
    ctx.shadowBlur = 12;
    ctx.font = `700 ${28 * ui}px ${MONO}`;
    ctx.fillText(title, x + width / 2, y + 46 * ui);
    ctx.shadowBlur = 0;
    ctx.font = `500 ${11 * ui}px ${MONO}`;
    ctx.fillStyle = 'rgba(214, 236, 224, 0.8)';
    ctx.fillText(subtitle, x + width / 2, y + 70 * ui);
    ctx.restore();
  }

  game.drawTitle = () => {
    const ctx = game.ctx;
    const ui = game.ui;
    const width = game.width;
    const height = game.height;
    const narrow = width < 560;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 12, 14, 0.42)';
    ctx.fillRect(0, 0, width, height);
    // The mark and the name. On a phone a finger on the glass leans the aircraft; the lean eases
    // back when the finger lifts, so the logo never sticks.
    const aim = game.logoAim;
    aim.x += (aim.tx - aim.x) * 0.2;
    aim.y += (aim.ty - aim.y) * 0.2;
    // The lockup must fit a phone in portrait too: cap it by the width as well as the height.
    const titleSize = Math.min(clamp(height * 0.13, 34, 112), width / 6.6);
    drawLockup(ctx, width / 2, height * 0.285, titleSize, { look: aim, glow: 22 * ui });
    ctx.textAlign = 'center';
    ctx.font = `500 ${(narrow ? 10.5 : 12 * ui)}px ${MONO}`;
    ctx.fillStyle = 'rgba(226, 240, 230, 0.9)';
    ctx.fillText('A LOW-LEVEL FLIGHT SIM OVER THE ELK HIGHLANDS', width / 2, height * (narrow ? 0.385 : 0.38));
    ctx.restore();

    const listUi = narrow ? Math.max(ui, 0.9) : ui;
    const listWidth = Math.min(width * (narrow ? 0.88 : 0.74), 640 * listUi);
    const listX = width / 2 - listWidth / 2;
    const top = height * (narrow ? 0.42 : 0.44);
    const rowH = (narrow ? 46 : 34) * listUi;
    const rowGap = (narrow ? 8 : 0) * listUi;
    MISSIONS.forEach((mission, index) => {
      const y = top + index * (rowH + rowGap);
      ctx.save();
      ctx.fillStyle = index === 1 ? 'rgba(157, 255, 196, 0.12)' : 'rgba(6, 18, 18, 0.55)';
      ctx.strokeStyle = index === 1 ? 'rgba(157, 255, 196, 0.34)' : 'rgba(157, 255, 196, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(listX, y, listWidth, rowH, 4 * listUi);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLOURS.hud;
      ctx.font = `700 ${12 * listUi}px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.fillText(`${index + 1}`, listX + 14 * listUi, y + (narrow ? 18 : 22) * listUi);
      ctx.fillStyle = '#e2f0e6';
      ctx.font = `600 ${11 * listUi}px ${MONO}`;
      ctx.fillText(mission.name, listX + 36 * listUi, y + (narrow ? 17 : 15) * listUi);
      ctx.fillStyle = 'rgba(226, 240, 230, 0.82)';
      ctx.font = `400 ${(narrow ? 10 : 9.5) * listUi}px ${MONO}`;
      // A narrow screen puts the summary on its own line so the objective stays visible.
      if (narrow) ctx.fillText(mission.summary, listX + 36 * listUi, y + 32 * listUi);
      else if (ctx.measureText(mission.summary).width <= listWidth - 48 * listUi) ctx.fillText(mission.summary, listX + 36 * listUi, y + 27 * listUi);
      ctx.restore();
    });

    const stripH = (narrow ? 58 : 52) * ui;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 12, 14, 0.74)';
    ctx.fillRect(0, height - stripH, width, stripH);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(236, 245, 238, 0.92)';
    ctx.font = `600 ${9.5 * ui}px ${MONO}`;
    if (game.touch) {
      ctx.fillText('TAP TO START RING RUN  ·  KEYBOARD TO FLY', width / 2, height - stripH / 2);
    } else if (narrow) {
      ctx.fillText('1-4 CHOOSE SORTIE  ·  ENTER FLIES RING RUN', width / 2, height - stripH + 22 * ui);
      ctx.fillStyle = 'rgba(226, 240, 230, 0.8)';
      ctx.fillText('W/S PITCH  ·  A/D ROLL  ·  Q/E RUDDER', width / 2, height - stripH + 42 * ui);
    } else {
      ctx.fillText('PRESS 1-4 TO FLY  ·  W/S PITCH  ·  A/D ROLL  ·  Q/E RUDDER  ·  SHIFT/CTRL THROTTLE', width / 2, height - 34 * ui);
      ctx.fillStyle = 'rgba(226, 240, 230, 0.76)';
      ctx.fillText('V CHANGES VIEW  ·  P PAUSES  ·  SPACE BRAKES  ·  R RESTARTS  ·  ENTER STARTS THE RING RUN', width / 2, height - 18 * ui);
    }
    ctx.restore();
  };

  game.drawBanner = () => {
    if (!game.banner) return;
    const ctx = game.ctx;
    const width = game.width;
    const height = game.height;
    const ui = width < 560 ? Math.max(game.ui, 0.9) : game.ui;
    ctx.save();
    ctx.textAlign = 'center';
    if (game.banner.mission) {
      const mission = game.banner.mission;
      ctx.font = `700 ${20 * ui}px ${MONO}`;
      ctx.fillStyle = COLOURS.hud;
      ctx.shadowColor = COLOURS.hud;
      ctx.shadowBlur = 14;
      ctx.fillText(mission.name, width / 2, height * 0.3);
      ctx.shadowBlur = 0;
      ctx.font = `400 ${10.5 * ui}px ${MONO}`;
      ctx.fillStyle = 'rgba(226, 240, 230, 0.8)';
      ctx.fillText(mission.summary, width / 2, height * 0.3 + 20 * ui);
      mission.brief.forEach((line, index) => {
        ctx.fillText(line, width / 2, height * 0.3 + (36 + index * 14) * ui);
      });
    } else if (game.banner.flash) {
      ctx.font = `700 ${16 * ui}px ${MONO}`;
      ctx.fillStyle = COLOURS.hudAmber;
      ctx.fillText(game.banner.flash, width / 2, height * 0.31);
      if (game.banner.remaining !== undefined) {
        ctx.font = `400 ${10 * ui}px ${MONO}`;
        ctx.fillStyle = 'rgba(226, 240, 230, 0.75)';
        ctx.fillText(`${game.banner.remaining} rings to go`, width / 2, height * 0.31 + 18 * ui);
      }
    }
    ctx.restore();
  };

  game.drawDebrief = () => {
    const ctx = game.ctx;
    const width = game.width;
    const height = game.height;
    const ui = width < 560 ? Math.max(game.ui, 0.92) : game.ui;
    const win = game.state === 'complete';
    const title = win ? 'SORTIE COMPLETE' : 'SORTIE FAILED';
    const subtitle = win
      ? `${game.result?.reason ?? ''} · ${describeTime(game.result?.time ?? 0)} airborne`
      : 'The aircraft hit the ground.';
    const cardWidth = Math.min(width * (width < 560 ? 0.9 : 0.72), 520 * ui);
    const cardHeight = 164 * ui;
    const x = width / 2 - cardWidth / 2;
    const y = height * 0.34;
    overlayCard(ctx, x, y, cardWidth, cardHeight, ui, title, subtitle);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `500 ${11 * ui}px ${MONO}`;
    ctx.fillStyle = 'rgba(226, 240, 230, 0.9)';
    const grade = game.result?.grade;
    if (grade) ctx.fillText(`ARRIVAL ${grade.grade} — ${grade.text}`, width / 2, y + 100 * ui);
    ctx.fillStyle = 'rgba(226, 240, 230, 0.82)';
    ctx.fillText(`FUEL ${Math.round(game.result?.fuel ?? 0)}% LEFT`, width / 2, y + (grade ? 118 : 100) * ui);
    ctx.font = `600 ${10 * ui}px ${MONO}`;
    ctx.fillStyle = COLOURS.hud;
    ctx.fillText(game.touch ? 'TAP TO FLY AGAIN' : 'R · FLY AGAIN', width / 2, y + cardHeight - 28 * ui);
    ctx.fillStyle = 'rgba(226, 240, 230, 0.78)';
    ctx.fillText(game.touch ? 'KEYBOARD 1-4 · CHOOSE A SORTIE' : '1-4 · CHOOSE A SORTIE', width / 2, y + cardHeight - 12 * ui);
    ctx.restore();
  };

  // P holds the flight: the simulation stops, the camera stays put and every sound is silenced.
  // Returns true when the game is now paused, false when it resumed, null when there is no flight to
  // hold (on the title card, or after the debrief).
  game.togglePause = () => {
    if (game.state === 'flying') {
      game.state = 'paused';
      game.pausedFrame = false;
      game.audio.setPaused(true);
      return true;
    }
    if (game.state === 'paused') {
      game.state = 'flying';
      game.audio.setPaused(false);
      return false;
    }
    return null;
  };

  game.drawPause = () => {
    const ctx = game.ctx;
    const width = game.width;
    const height = game.height;
    const ui = width < 560 ? Math.max(game.ui, 0.9) : game.ui;
    const mission = MISSIONS.find((m) => m.id === (game.world ? game.world.mission : 'free'));
    const rows = game.touch
      ? [['TAP', 'RESUME'], ['R', 'RESTART SORTIE'], ['V', 'CHANGE VIEW'], ['1-4', 'CHOOSE SORTIE'], ['M', 'SOUND ON / OFF']]
      : [['P', 'RESUME'], ['R', 'RESTART SORTIE'], ['V', 'CHANGE VIEW'], ['1-4', 'CHOOSE SORTIE'], ['M', 'SOUND ON / OFF']];
    const cardW = Math.min(width * 0.9, 560 * ui);
    const cardH = 168 * ui + rows.length * 30 * ui;
    const cardX = width / 2 - cardW / 2;
    const cardY = Math.max(16 * ui, height / 2 - cardH / 2);

    // Darken the held frame, never hide it: the sky and the aircraft stay readable behind the card.
    ctx.save();
    ctx.fillStyle = 'rgba(4, 10, 12, 0.62)';
    ctx.fillRect(0, 0, width, height);
    const glass = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
    glass.addColorStop(0, 'rgba(12, 30, 32, 0.96)');
    glass.addColorStop(1, 'rgba(5, 15, 17, 0.94)');
    ctx.fillStyle = glass;
    ctx.strokeStyle = 'rgba(157, 255, 196, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 10 * ui);
    ctx.fill();
    ctx.stroke();
    // Viewfinder corners: the card reads as a held frame, not a web dialog.
    ctx.strokeStyle = 'rgba(157, 255, 196, 0.8)';
    ctx.lineWidth = 2;
    const arm = 15 * ui;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = dx < 0 ? cardX - 7 * ui : cardX + cardW + 7 * ui;
      const y = dy < 0 ? cardY - 7 * ui : cardY + cardH + 7 * ui;
      ctx.beginPath();
      ctx.moveTo(x + dx * arm, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + dy * arm);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(157, 255, 196, 0.7)';
    ctx.font = `600 ${9 * ui}px ${MONO}`;
    ctx.fillText('FLIGHT HELD', width / 2, cardY + 26 * ui);
    ctx.fillStyle = COLOURS.hud;
    ctx.shadowColor = COLOURS.hud;
    ctx.shadowBlur = 16 * ui;
    ctx.font = `700 ${42 * ui}px ${MONO}`;
    ctx.fillText('PAUSED', width / 2, cardY + 68 * ui);
    ctx.shadowBlur = 0;
    const seconds = Math.floor(game.clock);
    const detail = `${mission ? mission.name : 'FREE FLIGHT'} · T+${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')} · FUEL ${Math.round(game.aircraft.fuel)}%`;
    ctx.fillStyle = 'rgba(226, 240, 230, 0.72)';
    ctx.font = `500 ${10.5 * ui}px ${MONO}`;
    ctx.fillText(detail, width / 2, cardY + 92 * ui);
    ctx.strokeStyle = 'rgba(157, 255, 196, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cardX + 26 * ui, cardY + 108 * ui);
    ctx.lineTo(cardX + cardW - 26 * ui, cardY + 108 * ui);
    ctx.stroke();
    ctx.restore();

    const rowX = cardX + 30 * ui;
    const keyW = 74 * ui;
    rows.forEach(([key, action], index) => {
      const y = cardY + 130 * ui + index * 30 * ui;
      ctx.save();
      ctx.fillStyle = 'rgba(157, 255, 196, 0.08)';
      ctx.strokeStyle = 'rgba(157, 255, 196, 0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(rowX, y - 9 * ui, keyW, 19 * ui, 3 * ui);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLOURS.hud;
      ctx.font = `700 ${10 * ui}px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(key, rowX + keyW / 2, y + 4 * ui);
      ctx.fillStyle = '#dbe9df';
      ctx.font = `500 ${11 * ui}px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.fillText(action, rowX + keyW + 16 * ui, y + 4 * ui);
      ctx.restore();
    });

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(226, 240, 230, 0.55)';
    ctx.font = `500 ${9 * ui}px ${MONO}`;
    ctx.fillText(game.touch ? 'TAP TO RESUME · AUDIO HELD' : 'AUDIO HELD · PRESS P TO RESUME', width / 2, cardY + cardH - 14 * ui);
    ctx.restore();
  };

  game.render = () => {
    // A held flight is one still frame: nothing rebuilds the world under the pause card until the
    // game resumes or the window changes size.
    if (game.state === 'paused' && game.pausedFrame) return;
    const ctx = game.ctx;
    const camera = game.camera;
    if (!game.world) game.startMission('free', { quiet: true });
    buildScene(game.scene, camera, game.world, game.aircraft, game.view);
    drawSky(ctx, camera, game.world.sky, game.width, game.height);
    renderScene(ctx, game.scene, game.world.sky);
    drawMotionStreaks(ctx, camera, game.width, game.height, game.time);
    drawVignette(ctx, game.width, game.height);
    if (game.showHud !== false && game.state !== 'title') drawHud(ctx, game);
    if (game.state === 'title') game.drawTitle();
    else if (game.state === 'crashed' || game.state === 'complete') game.drawDebrief();
    else if (game.state === 'paused') game.drawPause();
    else game.drawBanner();
    if (game.state === 'paused') game.pausedFrame = true;
  };

  return game;
}

export { FLIGHT, COLOURS };
