// CIRRUS — every number the simulation and the art direction share, in one place.
// Heights in metres, speeds in metres per second, angles in radians.

export const WORLD = {
  span: 8192, // terrain covers 8 km either side of the airfield
  cell: 32, // heightmap resolution
  seaLevel: -18,
  airfieldHeight: 44, // the plateau the runway sits on
  plateauRadius: 950,
  blendRadius: 1750,
  runwayLength: 1300,
  runwayWidth: 46,
  runwayHeading: 0, // north
  treeLine: 520, // trees only grow above this height
};

export const FLIGHT = {
  maxThrust: 12.6, // m/s^2 at full power, sea level
  dragCoefficient: 0.00092,
  stallSpeed: 31,
  cruiseSpeed: 96,
  neverExceed: 168,
  pitchRate: 0.78,
  rollRate: 1.85,
  rudderRate: 0.5,
  maxPitch: 1.02,
  maxRoll: 1.36,
  gearHeight: 2.1,
  touchdownSink: 3.4, // m/s a landing can take
  touchdownRoll: 0.3,
  brakeRate: 5.2,
  fuelBurnIdle: 0.014,
  fuelBurnFull: 0.235, // per second, percent
  gravity: 9.81,
};

// One palette used by terrain, sky, aircraft and HUD, so the whole frame sits in one light.
export const COLOURS = {
  skyTop: [30, 64, 104],
  skyHorizon: [198, 208, 192],
  sun: [255, 236, 188],
  haze: [196, 206, 200],
  water: [30, 72, 92],
  sand: [206, 186, 144],
  grassLow: [84, 112, 70],
  grassHigh: [146, 148, 94],
  rock: [118, 102, 92],
  snow: [238, 240, 236],
  asphalt: [58, 60, 64],
  hud: '#9dffc4',
  hudDim: 'rgba(157, 255, 196, 0.32)',
  hudAmber: '#ffd08a',
  hudRed: '#ff8f7a',
  ring: '#7ce8ff',
  ringGoal: '#ffc46b',
  panel: 'rgba(8, 22, 26, 0.62)',
};

export const MISSIONS = [
  {
    id: 'free',
    name: 'FREE FLIGHT',
    summary: 'Fly the highlands. No clock, no course.',
    brief: ['Hold W or S to pitch, A or D to roll.', 'Shift and Control work the throttle.'],
    rings: 0,
  },
  {
    id: 'rings',
    name: 'RING RUN',
    summary: 'Thread nine survey rings down the valley before the fuel runs out.',
    brief: ['Each ring you pass extends the clock.', 'Bank early: the turns are tight.'],
    rings: 9,
  },
  {
    id: 'canyon',
    name: 'CANYON DASH',
    summary: 'Low-level dash: five gates under the ridge, no second passes.',
    brief: ['Go low to keep the gates in sight.', 'Terrain contact ends the sortie.'],
    rings: 5,
  },
  {
    id: 'landing',
    name: 'TOUCHDOWN',
    summary: 'Approach down the valley, settle onto runway 36, roll out and stop.',
    brief: ['Under 300 m/min at the flare.', 'Keep the wings level on the centreline.'],
    rings: 0,
  },
];

// Deterministic camera/aircraft placements for the screenshots, so the same shot comes out twice.
export const SHOTS = {
  cover: {
    mission: 'rings',
    timeOfDay: 0.62,
    view: 'chase',
    aircraft: { x: 120, y: 168, z: 1180, yaw: 0.06, pitch: -0.06, roll: 0.36, speed: 96, throttle: 0.82, ring: 2 },
    camera: { yaw: 0.02, pitch: -0.05, roll: 0.3, distance: 21, height: 6.4 },
  },
  cockpit: {
    mission: 'rings',
    timeOfDay: 0.82,
    view: 'cockpit',
    aircraft: { x: -180, y: 260, z: 900, yaw: 0.42, pitch: 0.02, roll: -0.28, speed: 104, throttle: 0.74, ring: 3 },
  },
  ring: {
    mission: 'canyon',
    timeOfDay: 0.5,
    view: 'chase',
    aircraft: { x: 340, y: 120, z: 420, yaw: -0.34, pitch: -0.02, roll: -0.5, speed: 88, throttle: 0.88, ring: 1 },
    camera: { yaw: -0.36, pitch: -0.02, roll: -0.44, distance: 19, height: 5.2 },
  },
  landing: {
    mission: 'landing',
    timeOfDay: 0.24,
    view: 'chase',
    aircraft: { x: 9, y: 96, z: -1750, yaw: 0.02, pitch: -0.05, roll: 0.02, speed: 52, throttle: 0.24 },
    camera: { yaw: 0.0, pitch: -0.06, roll: 0.0, distance: 26, height: 7.5 },
  },
};

export const VIEW = {
  chaseDistance: 34,
  chaseHeight: 7,
  chaseLag: 3.2,
  fov: 1.62, // horizontal, radians: wide enough for a 1280 x 480 frame
  near: 0.7,
  far: 4600,
};
