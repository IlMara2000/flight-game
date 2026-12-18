// Boot: canvas sizing, the input map, the fixed-timestep loop, and the ?shot= hook the screenshots
// and any review of a frame use to hold the game still.

import { createGame } from './game.js';
import { clamp } from './math3d.js';

const canvas = document.getElementById('sky');
const statusLine = document.getElementById('sr-status');
const game = createGame(canvas);
// A handle for reviewing a frame by hand: window.__cirrus.world, .aircraft, .camera.

const params = new URLSearchParams(window.location.search);
// The invite chip lives in the page around the canvas; the menu and the debrief are when it shows.
const promoLink = document.getElementById('fb-promo');
let promoVisible = false;
const shotName = params.get('shot');
const shotMode = Boolean(shotName);
const startMission = params.get('mission');

const input = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, brake: false };
const keys = new Set();

function resize() {
  const width = Math.max(320, Math.round(window.innerWidth));
  const height = Math.max(240, Math.round(window.innerHeight));
  const dpr = shotMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  game.resize(canvas.width, canvas.height);
}

function say(text) {
  if (statusLine) statusLine.textContent = text;
}

function readKeys() {
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  const yawLeft = keys.has('KeyQ');
  const yawRight = keys.has('KeyE');
  const throttleUp = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const throttleDown = keys.has('ControlLeft') || keys.has('ControlRight');
  input.pitch = (up ? 1 : 0) - (down ? 1 : 0);
  input.roll = (right ? 1 : 0) - (left ? 1 : 0);
  input.yaw = (yawRight ? 1 : 0) - (yawLeft ? 1 : 0);
  input.throttleDelta = (throttleUp ? 0.55 : 0) - (throttleDown ? 0.55 : 0);
  input.brake = keys.has('Space');
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) {
    keys.add(event.code);
    return;
  }
  keys.add(event.code);
  game.audio.start();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();

  if (event.code === 'KeyV') {
    game.view = game.view === 'chase' ? 'cockpit' : 'chase';
    say(`View: ${game.view === 'chase' ? 'chase' : 'cockpit'}`);
  } else if (event.code === 'KeyR') {
    game.startMission(game.world ? game.world.mission : 'rings');
    say('Sortie restarted');
  } else if (event.code === 'KeyM') {
    say(game.audio.toggleMute() ? 'sound off' : 'sound on');
  } else if (event.code === 'KeyP' || event.code === 'Escape') {
    const paused = game.togglePause();
    if (paused !== null) say(paused ? 'Paused' : 'Flying');
  } else if (event.code === 'Enter') {
    if (game.state === 'title') game.startMission('rings');
  } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(event.code)) {
    const index = Number(event.code.slice(5)) - 1;
    const missions = ['free', 'rings', 'canyon', 'landing'];
    const names = ['Free Flight', 'Ring Run', 'Canyon Dash', 'Touchdown'];
    game.startMission(missions[index]);
    say(`Sortie: ${names[index]}`);
  }
});

window.addEventListener('keyup', (event) => keys.delete(event.code));

// Leaving the window holds the flight: the keys are released and the sound stops with the pause.
function holdFlight() {
  keys.clear();
  if (game.togglePause()) say('paused');
}
window.addEventListener('blur', holdFlight);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) holdFlight();
});

// The title mark leans toward the finger. On a phone the finger is the only pointer there is.
function aimLogo(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  game.logoAim.tx = clamp(((clientX - r.left) / r.width) * 2 - 1, -1, 1);
  game.logoAim.ty = clamp(((clientY - r.top) / r.height) * 2 - 1, -1, 1);
}

canvas.addEventListener('pointermove', (event) => aimLogo(event.clientX, event.clientY));
canvas.addEventListener('pointerup', () => {
  game.logoAim.tx = 0;
  game.logoAim.ty = 0;
});
canvas.addEventListener('pointerleave', () => {
  game.logoAim.tx = 0;
  game.logoAim.ty = 0;
});

canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  game.audio.start();
  game.aircraft.throttle = clamp(game.aircraft.throttle - event.deltaY * 0.0012, 0, 1);
  say(`throttle ${Math.round(game.aircraft.throttle * 100)}%`);
}, { passive: false });

canvas.addEventListener('pointerdown', () => {
  game.audio.start();
  if (game.state === 'title') game.startMission(startMission ?? 'rings');
  else if (game.state === 'paused') game.togglePause();
  else if (game.state === 'complete' || game.state === 'crashed') game.startMission(game.world ? game.world.mission : 'rings');
});

window.addEventListener('resize', resize);
resize();

if (shotMode) {
  const ok = game.loadShot(shotName);
  if (!ok) game.startMission('free', { quiet: true });
  document.body.style.cursor = 'none';
} else if (startMission) {
  game.startMission(startMission);
} else {
  game.startMission('rings', { quiet: true });
  game.state = 'title';
  game.aircraft.gearDown = false;
}

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  const delta = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!game.frozen) {
    accumulator += delta;
    let guard = 0;
    while (accumulator >= STEP && guard < 6) {
      readKeys();
      game.update(STEP, input);
      accumulator -= STEP;
      guard += 1;
    }
    if (guard === 6) accumulator = 0;
  } else {
    game.time += delta;
  }
  const wantPromo =
    !shotMode && (game.state === 'title' || game.state === 'complete' || game.state === 'crashed');
  if (wantPromo !== promoVisible) {
    promoVisible = wantPromo;
    if (promoLink) promoLink.dataset.show = wantPromo ? '1' : '0';
  }
  game.render();
  requestAnimationFrame(frame);
}

if (typeof window !== 'undefined') window.__cirrus = game;
requestAnimationFrame(frame);
say(game.touch ? 'CIRRUS ready. Tap to start the ring run.' : 'CIRRUS ready. Press 1 to 4 to choose a sortie.');
