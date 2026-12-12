// Two short recordings carry the bed of sound: a wind loop and a propeller loop, both in game/audio.
// A few oscillators carry the events. Nothing loads before the first key or tap, because browsers
// block audio until then. If a file is missing or will not decode, a quiet synthesised wind steps in,
// so the game is never silent by accident. Every continuous sound ramps to zero while the game is
// paused, muted or between sorties, so no tone is left running behind a menu.

const BEDS = {
  wind: 'audio/wind.mp3',
  prop: 'audio/prop.mp3',
};

export function createAudio() {
  const MASTER = 0.3;
  let context = null;
  let master = null;
  let muted = false;
  let paused = false;
  let ready = false;
  // One entry per recording: { source, gain }, or null until the file has decoded.
  const beds = { wind: null, prop: null };
  // The synthesised wind is a stand-in only, used when the recording does not arrive.
  let standIn = null;

  function start() {
    if (ready || typeof window === 'undefined') return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    context = new Ctor();
    master = context.createGain();
    master.gain.value = paused ? 0 : MASTER;
    master.connect(context.destination);
    ready = true;
    void loadBeds();
  }

  async function loadBeds() {
    const loaded = await Promise.all(
      Object.entries(BEDS).map(async ([name, path]) => {
        try {
          const response = await fetch(path);
          if (!response.ok) throw new Error(`${path} answered ${response.status}`);
          return [name, await context.decodeAudioData(await response.arrayBuffer())];
        } catch {
          return [name, null];
        }
      }),
    );
    if (!ready) return;
    let windMissing = false;
    for (const [name, buffer] of loaded) {
      if (!buffer) {
        if (name === 'wind') windMissing = true;
        continue;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = context.createGain();
      gain.gain.value = 0;
      if (name === 'prop') {
        // A little top end off the propeller: it sits under the picture instead of sawing through it.
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 2600;
        source.connect(filter);
        filter.connect(gain);
      } else {
        source.connect(gain);
      }
      gain.connect(master);
      source.start();
      beds[name] = { source, gain };
    }
    if (windMissing) buildStandIn();
  }

  // Filtered noise, the sound the game had before it had recordings.
  function buildStandIn() {
    if (standIn) return;
    const length = context.sampleRate * 2;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.6;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
    standIn = { gain, filter };
  }

  function applyMaster() {
    if (!ready) return;
    master.gain.setTargetAtTime(paused || muted ? 0 : MASTER, context.currentTime, 0.04);
  }

  // Silence the bed: pause, mute, the debrief and the crash all go through here.
  function hush() {
    if (!ready) return;
    const now = context.currentTime;
    for (const bed of Object.values(beds)) if (bed) bed.gain.gain.setTargetAtTime(0, now, 0.05);
    if (standIn) standIn.gain.gain.setTargetAtTime(0, now, 0.05);
  }

  // `level` scales the whole bed: 1 in flight, less on the title card, so the orbit behind the mark
  // is heard but never takes the room.
  function update(aircraft, level = 1) {
    if (!ready || !context) return;
    if (paused || muted) {
      hush();
      return;
    }
    const now = context.currentTime;
    const speed = Math.max(0, aircraft.speed ?? 0);
    const throttle = Math.max(0, Math.min(1, aircraft.throttle ?? 0));
    const airspeed = Math.min(1, speed / 150);
    const scale = Math.max(0, Math.min(1, level));

    // Wind rises with airspeed; the propeller follows the throttle and leans up as it opens.
    if (beds.wind) beds.wind.gain.gain.setTargetAtTime((0.15 + airspeed * 0.4) * scale, now, 0.4);
    if (beds.prop) {
      beds.prop.gain.gain.setTargetAtTime((0.3 + throttle * 0.7) * scale, now, 0.25);
      beds.prop.source.playbackRate.setTargetAtTime(0.92 + throttle * 0.2, now, 0.4);
    }
    if (standIn) {
      standIn.gain.gain.setTargetAtTime((0.01 + airspeed * 0.02) * scale, now, 0.35);
      standIn.filter.frequency.setTargetAtTime(420 + speed * 5, now, 0.35);
    }
  }

  function tone(frequency, duration, type, volume, slideTo) {
    if (!ready || !context || muted || paused) return;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type ?? 'sine';
    osc.frequency.value = frequency;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, context.currentTime + duration);
    gain.gain.value = volume ?? 0.12;
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start();
    osc.stop(context.currentTime + duration + 0.02);
  }

  return {
    start,
    update,
    // Pause holds every continuous sound at zero, recordings included.
    setPaused: (value) => {
      paused = Boolean(value);
      hush();
      applyMaster();
      return paused;
    },
    isPaused: () => paused,
    // Between sorties: keep event tones, stop the bed of sound.
    hush,
    chime: () => {
      tone(880, 0.18, 'sine', 0.1);
      setTimeout(() => tone(1320, 0.22, 'sine', 0.08), 90);
    },
    thud: (strength = 1) => tone(90, 0.3, 'triangle', 0.14 * strength, 45),
    alarm: () => tone(1240, 0.12, 'square', 0.05),
    toggleMute: () => {
      muted = !muted;
      hush();
      applyMaster();
      return muted;
    },
    isMuted: () => muted,
    dispose: () => {
      for (const bed of Object.values(beds)) if (bed) bed.source.stop();
      if (context) context.close();
      ready = false;
    },
  };
}
