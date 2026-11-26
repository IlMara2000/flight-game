// Sound made from oscillators and noise, no audio files: the engine note follows the throttle, the
// wind follows the speed, and every event you care about has its own voice.

export function createAudio() {
  let context = null;
  let master = null;
  let engine = null;
  let wind = null;
  let muted = false;
  let ready = false;

  function start() {
    if (ready || typeof window === 'undefined') return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    context = new Ctor();
    master = context.createGain();
    master.gain.value = 0.5;
    master.connect(context.destination);

    // Engine: two detuned saws through a low pass, the classic light-aircraft drone.
    engine = { gain: context.createGain(), filter: context.createBiquadFilter(), a: null, b: null };
    engine.gain.gain.value = 0;
    engine.filter.type = 'lowpass';
    engine.filter.frequency.value = 900;
    engine.a = context.createOscillator();
    engine.a.type = 'sawtooth';
    engine.a.frequency.value = 62;
    engine.b = context.createOscillator();
    engine.b.type = 'square';
    engine.b.frequency.value = 31;
    engine.a.connect(engine.filter);
    engine.b.connect(engine.filter);
    engine.filter.connect(engine.gain);
    engine.gain.connect(master);
    engine.a.start();
    engine.b.start();

    // Wind: filtered noise, its level tied to airspeed.
    const length = context.sampleRate * 2;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 780;
    filter.Q.value = 0.7;
    wind = { gain: context.createGain(), filter };
    wind.gain.gain.value = 0;
    source.connect(filter);
    filter.connect(wind.gain);
    wind.gain.connect(master);
    source.start();

    ready = true;
  }

  function update(aircraft) {
    if (!ready || !context) return;
    const power = aircraft.throttle * (aircraft.fuel > 0 ? 1 : 0);
    const now = context.currentTime;
    const targetGain = muted ? 0 : 0.09 + power * 0.1;
    engine.gain.gain.setTargetAtTime(targetGain, now, 0.18);
    engine.filter.frequency.setTargetAtTime(420 + power * 1500, now, 0.2);
    engine.a.frequency.setTargetAtTime(58 + power * 62 + aircraft.speed * 0.08, now, 0.25);
    engine.b.frequency.setTargetAtTime(29 + power * 31, now, 0.25);
    wind.gain.gain.setTargetAtTime(muted ? 0 : 0.02 + Math.min(1, aircraft.speed / 120) * 0.1, now, 0.3);
    wind.filter.frequency.setTargetAtTime(500 + aircraft.speed * 8, now, 0.3);
  }

  function tone(frequency, duration, type, volume, slideTo) {
    if (!ready || !context || muted) return;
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
    chime: () => {
      tone(880, 0.18, 'sine', 0.1);
      setTimeout(() => tone(1320, 0.22, 'sine', 0.08), 90);
    },
    thud: (strength = 1) => tone(90, 0.3, 'triangle', 0.14 * strength, 45),
    alarm: () => tone(1240, 0.12, 'square', 0.05),
    toggleMute: () => {
      muted = !muted;
      return muted;
    },
    isMuted: () => muted,
    dispose: () => {
      if (context) context.close();
      ready = false;
    },
  };
}
