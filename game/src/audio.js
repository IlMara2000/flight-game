// Sound made from oscillators and noise, no audio files. There is no engine drone: only a soft wind
// that follows airspeed and one short tone per event. Every continuous sound ramps to zero while the
// game is paused, muted or between sorties, so no tone is left running behind a menu.

export function createAudio() {
  const MASTER = 0.3;
  let context = null;
  let master = null;
  let wind = null;
  let muted = false;
  let paused = false;
  let ready = false;

  function start() {
    if (ready || typeof window === 'undefined') return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    context = new Ctor();
    master = context.createGain();
    master.gain.value = paused ? 0 : MASTER;
    master.connect(context.destination);

    // Wind: filtered noise, its level tied to airspeed. Kept low: it sits under the plane, it does
    // not fill the room.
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
    wind = { gain: context.createGain(), filter };
    wind.gain.gain.value = 0;
    source.connect(filter);
    filter.connect(wind.gain);
    wind.gain.connect(master);
    source.start();

    ready = true;
  }

  function applyMaster() {
    if (!ready) return;
    master.gain.setTargetAtTime(paused || muted ? 0 : MASTER, context.currentTime, 0.04);
  }

  function hushWind() {
    if (!ready) return;
    wind.gain.gain.setTargetAtTime(0, context.currentTime, 0.05);
  }

  function update(aircraft) {
    if (!ready || !context) return;
    if (paused || muted) {
      hushWind();
      return;
    }
    const speed = Math.max(0, aircraft.speed);
    const now = context.currentTime;
    wind.gain.gain.setTargetAtTime(0.01 + Math.min(1, speed / 150) * 0.02, now, 0.35);
    wind.filter.frequency.setTargetAtTime(420 + speed * 5, now, 0.35);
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
    // Pause holds every continuous sound at zero: the engine is gone, but the wind goes quiet too.
    setPaused: (value) => {
      paused = Boolean(value);
      hushWind();
      applyMaster();
      return paused;
    },
    isPaused: () => paused,
    // Between sorties: keep event tones, stop the bed of sound.
    hush: hushWind,
    chime: () => {
      tone(880, 0.18, 'sine', 0.1);
      setTimeout(() => tone(1320, 0.22, 'sine', 0.08), 90);
    },
    thud: (strength = 1) => tone(90, 0.3, 'triangle', 0.14 * strength, 45),
    alarm: () => tone(1240, 0.12, 'square', 0.05),
    toggleMute: () => {
      muted = !muted;
      hushWind();
      applyMaster();
      return muted;
    },
    isMuted: () => muted,
    dispose: () => {
      if (context) context.close();
      ready = false;
    },
  };
}
