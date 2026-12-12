// All game sounds, made in the browser with Web Audio (no sound files).
// The mute choice is shared with the first page.
const KEY = "survival-city-muted";
let audio = null;
let unlocked = false; // true after the first click or key press
let held = false; // true while the game is paused: clicks must not wake the sound
const volume = () => { const v = Number(localStorage.getItem("survival-city-volume")); return localStorage.getItem("survival-city-volume") === null || Number.isNaN(v) ? 1 : v; };
// The player's choices from the Settings panel (shared with the first page).
const prefs = () => {
  try { return { music: true, effects: true, voice: true, ...JSON.parse(localStorage.getItem("survival-city-settings") || "{}") }; }
  catch { return { music: true, effects: true, voice: true }; }
};
let muted = localStorage.getItem(KEY) === "1";

// Browsers only start sound after a click or key press, so every touch wakes the audio up.
function wake() {
  unlocked = true;
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === "suspended" && !held) audio.resume();
  return audio;
}
for (const name of ["pointerdown", "keydown"]) {
  addEventListener(name, () => {
    wake();
    startWorld();
    setWorld();
    runMusic();
  }, { capture: true });
}

// ---- Space: every effect passes through a short reverb, so it sounds like a street and not a speaker ----
let room = null;
function bus() {
  const c = wake();
  if (!room) {
    room = c.createGain();
    room.connect(loudness()); // the direct sound
    const verb = c.createConvolver();
    const length = Math.floor(c.sampleRate * 1.7);
    const impulse = c.createBuffer(2, length, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.6; // an echo that fades away
    }
    verb.buffer = impulse;
    const wet = c.createGain();
    wet.gain.value = 0.22;
    room.connect(verb).connect(wet).connect(loudness()); // the echo
  }
  return room;
}

// ---- Building blocks: noise, tones, sirens. Everything goes through the master volume ----
const noises = {};
// White noise is hiss; brown noise is a deep rumble (like far-off traffic, thunder or an earthquake).
function noiseBuffer(kind) {
  if (noises[kind]) return noises[kind];
  const c = wake();
  const buffer = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = kind === "brown" ? last * 3.5 : white;
  }
  return (noises[kind] = buffer);
}

// Noise that keeps playing. Returns its volume knob.
function loopNoise(kind, filterType, frequency, volume, q = 1) {
  const c = wake();
  const source = c.createBufferSource();
  source.buffer = noiseBuffer(kind);
  source.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const gain = c.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(bus());
  source.start();
  return gain;
}

// A short burst of noise that fades out: a splash, a pop, a crack, a rumble, a crowd.
function burst({ kind = "white", filterType = "bandpass", from = 2000, to = from, seconds = 0.3, volume = 0.3, delay = 0, pan = 0, q = 1, swell = 0 }) {
  const c = wake();
  const source = c.createBufferSource();
  source.buffer = noiseBuffer(kind);
  const filter = c.createBiquadFilter();
  filter.type = filterType;
  filter.Q.value = q;
  const at = c.currentTime + delay;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
  const gain = c.createGain();
  if (swell) {
    // a crowd: it grows, then fades
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + seconds * swell);
  } else {
    gain.gain.setValueAtTime(volume, at);
  }
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  source.connect(filter).connect(gain).connect(new StereoPannerNode(c, { pan })).connect(bus());
  source.start(at, Math.random() * Math.max(0, 3.8 - seconds), seconds + 0.05);
}

// A musical tone with a soft start and end. Slide it with `to`.
function tone(type, frequency, seconds, volume, { delay = 0, lowpass = 3000, pan = 0, to = frequency, attack = 0.04 } = {}) {
  const c = wake();
  const osc = c.createOscillator();
  osc.type = type;
  const at = c.currentTime + delay;
  osc.frequency.setValueAtTime(frequency, at);
  if (to !== frequency) osc.frequency.linearRampToValueAtTime(to, at + seconds);
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = lowpass;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + attack);
  gain.gain.setValueAtTime(volume, at + Math.max(attack, seconds - 0.1));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(filter).connect(gain).connect(new StereoPannerNode(c, { pan })).connect(bus());
  osc.start(at);
  osc.stop(at + seconds + 0.05);
}

// A siren like the real thing: two waves with a little wobble, the horn's resonance, and the vehicle
// drives past: it moves across the speakers, swells, then fades while its pitch falls (the Doppler effect).
function siren({ low = 650, high = 1350, rate = 0.4, seconds = 2.5, volume = 0.1, delay = 0, pan = 0, pass = true }) {
  const c = wake();
  const at = c.currentTime + delay;
  const sweep = c.createOscillator();
  sweep.type = "triangle";
  sweep.frequency.value = rate;
  const depth = c.createGain();
  depth.gain.value = (high - low) / 2;
  sweep.connect(depth);
  const vibrato = c.createOscillator();
  vibrato.frequency.value = 5.5;
  const vibratoDepth = c.createGain();
  vibratoDepth.gain.value = 12;
  vibrato.connect(vibratoDepth);
  const mix = c.createGain();
  const waves = [["sawtooth", 0], ["square", 8]].map(([type, detune]) => {
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.value = (low + high) / 2;
    depth.connect(osc.frequency);
    vibratoDepth.connect(osc.detune);
    osc.detune.setValueAtTime(pass ? 45 + detune : detune, at);
    if (pass) osc.detune.linearRampToValueAtTime(-70 + detune, at + seconds);
    osc.connect(mix);
    return osc;
  });
  const resonance = c.createBiquadFilter();
  resonance.type = "peaking";
  resonance.frequency.value = 1500;
  resonance.gain.value = 7;
  const lowpass = c.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 2800;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + seconds * (pass ? 0.42 : 0.1));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  const panner = new StereoPannerNode(c, { pan: pass ? pan - 0.7 : pan });
  if (pass) panner.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, pan + 0.7)), at + seconds);
  mix.connect(resonance).connect(lowpass).connect(gain).connect(panner).connect(bus());
  for (const node of [...waves, sweep, vibrato]) {
    node.start(at);
    node.stop(at + seconds + 0.1);
  }
}

// A bell: a sine and four higher partials that are not whole multiples, each dying away at its own speed.
function bell(frequency, volume = 0.1, delay = 0, seconds = 1.6) {
  [[1, 1], [2.01, 0.5], [2.76, 0.35], [5.4, 0.18], [8.93, 0.08]].forEach(([ratio, level], i) =>
    tone("sine", frequency * ratio, seconds / (1 + i * 0.7), volume * level, { delay, attack: 0.004 }));
}

// A crowd: noise through the three "vowel" bands of a human voice, wobbling like many people shouting.
function crowd(seconds, volume) {
  const c = wake();
  const at = c.currentTime;
  for (const [frequency, level, wobble] of [[700, 1, 5.2], [1250, 0.8, 4.1], [2700, 0.45, 6.3]]) {
    const source = c.createBufferSource();
    source.buffer = noiseBuffer("white");
    source.loop = true;
    const band = c.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = frequency;
    band.Q.value = 2.2;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume * level, at + seconds * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    const wobbler = c.createOscillator();
    wobbler.frequency.value = wobble;
    const wobbleDepth = c.createGain();
    wobbleDepth.gain.value = volume * level * 0.25;
    wobbler.connect(wobbleDepth).connect(gain.gain);
    source.connect(band).connect(gain).connect(bus());
    for (const node of [source, wobbler]) {
      node.start(at);
      node.stop(at + seconds + 0.1);
    }
  }
}

// Small crackles: lots of tiny pops, like wood burning.
const crackles = (count, seconds, volume = 0.3) => {
  for (let i = 0; i < count; i++) {
    burst({ from: 1800 + Math.random() * 4500, seconds: 0.012 + Math.random() * 0.03, volume: volume * (0.3 + Math.random()), delay: Math.random() * seconds, pan: Math.random() * 1.2 - 0.6, q: 3 });
  }
};

const SOUNDS = {
  tick: () => burst({ from: 3500, to: 2500, seconds: 0.03, volume: 0.18, q: 4 }),
  ding: () => bell(1318, 0.12),
  chime: () => [880, 1109, 1319].forEach((frequency, i) => bell(frequency, 0.09, i * 0.16, 1.3)),
  // Walkie-talkie: static, a click and a short beep.
  squelch: () => {
    burst({ kind: "white", filterType: "highpass", from: 1800, to: 1800, seconds: 0.16, volume: 0.22 });
    burst({ from: 1900, to: 1600, seconds: 0.16, volume: 0.2, q: 1.5 });
    tone("sine", 1000, 0.07, 0.05, { delay: 0.17 });
  },
  // Each disaster sounds like itself: ignition and roar, rubble and a deep groan, a wave crashing.
  Fire: () => {
    siren({ seconds: 2.4, volume: 0.06, pass: false });
    burst({ from: 200, to: 1600, seconds: 0.5, volume: 0.5, swell: 0.7 }); // the whoosh of ignition
    burst({ kind: "brown", filterType: "lowpass", from: 700, to: 220, seconds: 2.6, volume: 0.7, delay: 0.3 }); // the roar
    crackles(34, 2.4, 0.45);
  },
  Earthquake: () => {
    burst({ kind: "brown", filterType: "lowpass", from: 140, to: 45, seconds: 3, volume: 1.5 });
    tone("sine", 42, 2.8, 0.4, { to: 30 });
    tone("sawtooth", 95, 2.2, 0.05, { to: 58, lowpass: 260, delay: 0.3 }); // the building groans
    for (let i = 0; i < 16; i++) burst({ from: 600 + Math.random() * 3000, seconds: 0.04 + Math.random() * 0.12, volume: 0.22, delay: 0.2 + Math.random() * 2.4, pan: Math.random() * 2 - 1, q: 2.5 }); // stones and glass
    burst({ kind: "brown", filterType: "lowpass", from: 300, to: 80, seconds: 1.4, volume: 0.9, delay: 1.6 }); // something big falls
    siren({ seconds: 2.4, volume: 0.045, delay: 0.5, pass: false });
  },
  Flood: () => {
    burst({ kind: "brown", filterType: "lowpass", from: 1000, to: 280, seconds: 2.8, volume: 1.1, swell: 0.25 }); // the wave arrives
    burst({ filterType: "highpass", from: 3000, to: 2500, seconds: 2.8, volume: 0.16, delay: 0.2, swell: 0.3 }); // spray
    for (let i = 0; i < 14; i++) tone("sine", 350 + Math.random() * 500, 0.09, 0.05, { delay: 0.6 + Math.random() * 2.2, to: 700 + Math.random() * 600, pan: Math.random() * 1.6 - 0.8 }); // bubbles
    siren({ seconds: 2.4, volume: 0.045, delay: 0.5, pass: false });
  },
  // Police: a fast "yelp" siren that drives past.
  police: () => siren({ low: 700, high: 1500, rate: 3.2, seconds: 2.2, volume: 0.07, pan: -0.2 }),
  // The whole team rolls out: police yelp, ambulance nee-naw, then the fire truck air horn.
  dispatch: () => {
    SOUNDS.squelch();
    SOUNDS.police();
    setTimeout(() => SOUNDS.ambulance(), 600);
    setTimeout(() => SOUNDS.horn(), 1400);
  },
  // Fire truck air horn: a rich low chord, two blasts, the pitch sags a little at the end of each.
  horn: () => [0, 0.85].forEach((delay) => [233, 294, 349].forEach((f) => {
    tone("sawtooth", f, 0.7, 0.05, { delay, lowpass: 1500, pan: 0.5, to: f * 0.985, attack: 0.03 });
    tone("square", f * 1.004, 0.7, 0.025, { delay, lowpass: 1200, pan: 0.5, to: f * 0.99, attack: 0.03 });
  })),
  // European ambulance: "nee-naw", with the horn resonance and a pass-by.
  ambulance: () => {
    siren({ low: 770, high: 960, rate: 1.15, seconds: 2.6, volume: 0.06, pan: 0.3 });
  },
  // Tape rewind: a motor whine rising and a quick scratchy whir.
  rewind: () => {
    tone("sawtooth", 180, 0.6, 0.05, { to: 900, lowpass: 1600 });
    burst({ from: 3800, to: 600, seconds: 0.6, volume: 0.3, q: 2 });
    for (let i = 0; i < 10; i++) burst({ from: 4000, seconds: 0.012, volume: 0.15, delay: i * 0.05, q: 3 });
  },
  // A crowd cheers and claps, then a bell rings for the rescue.
  cheer: () => {
    crowd(2.2, 0.55);
    for (let i = 0; i < 40; i++) burst({ from: 1500 + Math.random() * 1500, seconds: 0.02 + Math.random() * 0.03, volume: 0.22, delay: 0.2 + i * 0.045 + Math.random() * 0.03, pan: Math.random() * 1.6 - 0.8, q: 1.5 }); // clapping
    [1047, 1319, 1568].forEach((frequency, i) => bell(frequency, 0.07, 0.15 + i * 0.12, 1.2));
  },
  // The classic sad trombone: two sliding notes that droop.
  sad: () => {
    tone("sawtooth", 311, 0.5, 0.09, { lowpass: 800, to: 294, attack: 0.06 });
    tone("sawtooth", 277, 1.1, 0.09, { lowpass: 700, delay: 0.55, to: 207, attack: 0.06 });
    burst({ kind: "brown", filterType: "lowpass", from: 200, to: 70, seconds: 1, volume: 0.5, delay: 0.5 });
  },
  gameover: () => {
    [330, 294, 262, 196].forEach((frequency, i) => tone("sawtooth", frequency, 0.8, 0.09, { lowpass: 700, delay: i * 0.55, to: frequency * 0.95, attack: 0.06 }));
    burst({ kind: "brown", filterType: "lowpass", from: 120, to: 40, seconds: 3, volume: 1 });
    bell(98, 0.12, 2.1, 3);
  },
  // A short brass fanfare with a crowd.
  win: () => {
    [[523, 659, 784], [523, 659, 784], [587, 740, 880], [659, 784, 1047]].forEach((chord, i) =>
      chord.forEach((frequency) => tone("sawtooth", frequency, i === 3 ? 1.3 : 0.24, 0.04, { delay: i * 0.25, lowpass: 2200, attack: 0.025 })));
    crowd(2.4, 0.4);
    [1319, 1568, 2093].forEach((frequency, i) => bell(frequency, 0.06, 1.0 + i * 0.1, 1.5));
  },
};

// The dispatcher: the browser's own text-to-speech, with a radio squelch before and after.
let speaking = 0;
function say(text) {
  if (held || muted || !unlocked || !prefs().voice || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  SOUNDS.squelch();
  const speech = new SpeechSynthesisUtterance(text);
  speech.rate = 1.05;
  speech.pitch = 0.7;
  speech.volume = 0.95;
  const voice = speechSynthesis.getVoices().find((one) => /^en[-_](US|GB)/i.test(one.lang));
  if (voice) speech.voice = voice;
  const mine = ++speaking;
  speech.onend = () => mine === speaking && !muted && SOUNDS.squelch();
  speechSynthesis.speak(speech);
}

// The city around you: traffic hum, far-off horns, the roar and crackle of fire, and water.
let world = null;
const level = { traffic: 0, fire: 0, flood: 0 };
function startWorld() {
  if (world || !unlocked) return;
  world = {
    traffic: loopNoise("brown", "lowpass", 420, 0),
    fire: loopNoise("brown", "bandpass", 260, 0, 0.8),
    water: loopNoise("brown", "bandpass", 520, 0, 0.7),
  };
  setInterval(() => {
    if (!muted && level.fire > 0) crackles(Math.round(level.fire * (2 + Math.random() * 4)), 0.1, 0.25);
  }, 110);
  (function horn() {
    setTimeout(() => {
      if (!muted && level.traffic > 0) {
        const pan = Math.random() * 1.6 - 0.8;
        [0, 0.28].forEach((delay) => tone("sawtooth", 420 + Math.random() * 60, 0.22, 0.03, { delay, lowpass: 700, pan }));
      }
      horn();
    }, 6000 + Math.random() * 9000);
  })();
}
function setWorld() {
  if (!world) return;
  const t = audio.currentTime;
  const on = prefs().effects ? 1 : 0;
  world.traffic.gain.setTargetAtTime(level.traffic * 0.22 * on, t, 0.5);
  world.fire.gain.setTargetAtTime(level.fire * 0.14 * on, t, 0.5);
  world.water.gain.setTargetAtTime(level.flood * 0.12 * on, t, 0.5);
}

// ---- Music and engine hum: both go through one master volume that the mute button controls ----
let master = null;
const loudness = () => {
  const c = wake();
  if (!master) {
    master = c.createGain();
    master.connect(c.destination);
  }
  master.gain.value = muted ? 0 : volume();
  return master;
};

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
// Chords as MIDI notes: bright in the day, darker at night.
const DAY = [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]];
const NIGHT = [[45, 48, 52], [41, 45, 48], [48, 52, 55], [40, 44, 47]];
const song = { wanted: false, timer: null, next: 0, step: 0, intensity: 0, night: false };

function note(frequency, at, seconds, type, volume) {
  const c = audio;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(gain).connect(loudness());
  osc.start(at);
  osc.stop(at + seconds + 0.05);
}

function drum(at, frequency, seconds, volume) {
  const c = audio;
  if (frequency > 1000) {
    // hi-hat: a very short burst of noise
    const buffer = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = c.createBufferSource();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    source.buffer = buffer;
    filter.type = "highpass";
    filter.frequency.value = 6000;
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(loudness());
    source.start(at);
  } else {
    // kick: a sine that drops fast
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.frequency.setValueAtTime(frequency, at);
    osc.frequency.exponentialRampToValueAtTime(40, at + seconds);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain).connect(loudness());
    osc.start(at);
    osc.stop(at + seconds + 0.05);
  }
}

// Schedules the next few notes a little ahead of time, so the beat stays steady.
function playAhead() {
  if (!audio || audio.state !== "running") return;
  const beat = 60 / (88 + 34 * song.intensity); // faster when the city is in trouble
  const eighth = beat / 2;
  const musicOn = prefs().music;
  if (song.next < audio.currentTime) song.next = audio.currentTime + 0.05;
  while (song.next < audio.currentTime + 0.4) {
    const step = song.step;
    const chord = (song.night ? NIGHT : DAY)[(step >> 4) % 4];
    const at = song.next;
    if (musicOn && step % 4 === 0) note(hz(chord[0] - 12), at, beat * 1.7, "triangle", 0.2); // bass
    if (musicOn) note(hz(chord[(step * 2 + (step >> 3)) % 3] + 12), at, eighth * 0.9, "square", 0.025 + 0.02 * song.intensity); // arpeggio
    if (musicOn && song.intensity > 0.25 && step % 2 === 1) drum(at, 8000, 0.05, 0.05); // hi-hat
    if (musicOn && song.intensity > 0.5 && step % 4 === 0) drum(at, 140, 0.18, 0.35); // kick
    song.next += eighth;
    song.step++;
  }
}

function runMusic() {
  if (song.timer || !song.wanted || !unlocked) return;
  loudness();
  song.timer = setInterval(playAhead, 120);
}

// The engine hum: two low saw waves that rise and fall with the number of vehicles out.
let engine = null;
let engineLevel = -1;
let wantedEngine = 0;
function setEngine(level) {
  if (!unlocked) return;
  const rounded = Math.round(level * 20) / 20;
  if (rounded === engineLevel) return;
  engineLevel = rounded;
  const c = wake();
  if (!engine) {
    const low = c.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 260;
    const gain = c.createGain();
    gain.gain.value = 0;
    low.connect(gain).connect(loudness());
    const waves = [55, 55.8].map((frequency) => {
      const osc = c.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = frequency;
      osc.connect(low);
      osc.start();
      return osc;
    });
    // A slow wobble makes it sound like an engine, not a tone.
    const wobble = c.createOscillator();
    const depth = c.createGain();
    wobble.frequency.value = 9;
    depth.gain.value = 0.015;
    wobble.connect(depth).connect(gain.gain);
    wobble.start();
    engine = { gain, waves };
  }
  engine.gain.gain.setTargetAtTime(rounded * 0.13, c.currentTime, 0.4);
  engine.waves.forEach((osc, i) => osc.frequency.setTargetAtTime(50 + rounded * 38 + i * 0.8, c.currentTime, 0.4));
}

export const sound = {
  // Music on or off. It waits for the first click, then plays until it is switched off.
  music(on) {
    song.wanted = on;
    level.traffic = on ? 1 : 0;
    if (!on) level.fire = level.flood = 0;
    startWorld();
    setWorld();
    if (on) {
      runMusic();
    } else {
      clearInterval(song.timer);
      song.timer = null;
      setEngine(0);
    }
  },
  // How tense the city is, from 0 to 1. Tense music is faster and has drums.
  tension(value, night) {
    song.intensity = Math.max(0, Math.min(1, value));
    song.night = night;
  },
  // Which disasters are burning or flooding right now: they add crackle and water to the city sound.
  hazards(fire, flood) {
    level.fire = fire ? 1 : 0;
    level.flood = flood ? 1 : 0;
    setWorld();
  },
  say,
  // How many vehicles are out, from 0 to 1.
  engine(level) {
    wantedEngine = level;
    setEngine(prefs().effects ? level : 0);
  },
  // Called when the player changes a setting: the new volume and switches take effect now.
  refresh() {
    if (master) master.gain.value = muted ? 0 : volume();
    setWorld();
    setEngine(prefs().effects ? wantedEngine : 0);
    if (!prefs().voice && "speechSynthesis" in window) speechSynthesis.cancel();
  },
  play(name) {
    if (!muted && unlocked && prefs().effects && SOUNDS[name]) SOUNDS[name]();
  },
  // Pause the whole soundscape while the game is paused, and bring it back on resume.
  pause(on) {
    held = on;
    if (audio) (on ? audio.suspend() : audio.resume());
    if ("speechSynthesis" in window) (on ? speechSynthesis.pause() : speechSynthesis.resume());
  },
  // Set the muted state directly (the Settings panel uses this).
  setMuted(value) {
    muted = value;
    localStorage.setItem(KEY, muted ? "1" : "0");
    if (master) master.gain.value = muted ? 0 : volume();
    if (muted && "speechSynthesis" in window) speechSynthesis.cancel();
    return muted;
  },
  get muted() {
    return muted;
  },
  toggle() {
    muted = !muted;
    localStorage.setItem(KEY, muted ? "1" : "0");
    if (master) master.gain.value = muted ? 0 : volume();
    if (muted && "speechSynthesis" in window) speechSynthesis.cancel();
    if (!muted) SOUNDS.tick();
    return muted;
  },
};
