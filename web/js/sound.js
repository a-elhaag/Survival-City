// All game sounds, made in the browser with Web Audio (no sound files).
// The mute choice is shared with the first page.
const KEY = "survival-city-muted";
let audio = null;
let unlocked = false; // true after the first click or key press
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
  if (audio.state === "suspended") audio.resume();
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
  source.connect(filter).connect(gain).connect(loudness());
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
  source.connect(filter).connect(gain).connect(new StereoPannerNode(c, { pan })).connect(loudness());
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
  osc.connect(filter).connect(gain).connect(new StereoPannerNode(c, { pan })).connect(loudness());
  osc.start(at);
  osc.stop(at + seconds + 0.05);
}

// A siren: a sawtooth whose pitch is swept up and down by a slow wave, like a real wail.
function siren({ low = 650, high = 1350, rate = 0.4, seconds = 2.5, volume = 0.1, delay = 0, pan = 0 }) {
  const c = wake();
  const at = c.currentTime + delay;
  const osc = c.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.value = (low + high) / 2;
  const sweep = c.createOscillator();
  sweep.type = "triangle";
  sweep.frequency.value = rate;
  const depth = c.createGain();
  depth.gain.value = (high - low) / 2;
  sweep.connect(depth).connect(osc.frequency);
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 2400;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.25);
  gain.gain.setValueAtTime(volume, at + seconds - 0.3);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(filter).connect(gain).connect(new StereoPannerNode(c, { pan })).connect(loudness());
  for (const node of [osc, sweep]) {
    node.start(at);
    node.stop(at + seconds + 0.05);
  }
}

// Small crackles: lots of tiny pops, like wood burning.
const crackles = (count, seconds, volume = 0.3) => {
  for (let i = 0; i < count; i++) {
    burst({ from: 1800 + Math.random() * 4500, seconds: 0.012 + Math.random() * 0.03, volume: volume * (0.3 + Math.random()), delay: Math.random() * seconds, pan: Math.random() * 1.2 - 0.6, q: 3 });
  }
};

const SOUNDS = {
  tick: () => tone("square", 1300, 0.05, 0.04),
  ding: () => (tone("sine", 1000, 0.25, 0.12), tone("sine", 1500, 0.35, 0.08, { delay: 0.08 })),
  chime: () => [660, 880, 1320].forEach((frequency, i) => tone("triangle", frequency, 0.5, 0.1, { delay: i * 0.14 })),
  // Walkie-talkie: a hiss burst and a little beep.
  squelch: () => {
    burst({ from: 2200, to: 1500, seconds: 0.18, volume: 0.25, q: 0.8 });
    tone("sine", 1400, 0.07, 0.05, { delay: 0.17 });
  },
  // Each disaster sounds like itself.
  Fire: () => {
    siren({ seconds: 2.2, volume: 0.07 });
    crackles(26, 2, 0.4);
    burst({ kind: "brown", filterType: "lowpass", from: 500, to: 200, seconds: 2, volume: 0.6 });
  },
  Earthquake: () => {
    burst({ kind: "brown", filterType: "lowpass", from: 140, to: 50, seconds: 2.6, volume: 1.4 });
    tone("sine", 38, 2.4, 0.35);
    for (let i = 0; i < 12; i++) burst({ from: 700 + Math.random() * 2500, seconds: 0.05 + Math.random() * 0.1, volume: 0.25, delay: Math.random() * 2.2, pan: Math.random() * 2 - 1, q: 2 }); // cracks and falling stones
    siren({ seconds: 2.2, volume: 0.05, delay: 0.4 });
  },
  Flood: () => {
    burst({ kind: "brown", filterType: "lowpass", from: 900, to: 300, seconds: 2.4, volume: 1.1 }); // the wave
    burst({ filterType: "highpass", from: 3000, to: 3000, seconds: 2.6, volume: 0.15, delay: 0.3 }); // spray
    siren({ seconds: 2.2, volume: 0.05, delay: 0.4 });
  },
  // Police: a fast "yelp" siren.
  police: () => siren({ low: 700, high: 1500, rate: 3.2, seconds: 1.6, volume: 0.07, pan: -0.5 }),
  // The whole team rolls out: police yelp, ambulance nee-naw, then the fire truck air horn.
  dispatch: () => {
    SOUNDS.squelch();
    SOUNDS.police();
    setTimeout(() => SOUNDS.ambulance(), 500);
    setTimeout(() => SOUNDS.horn(), 1300);
  },
  // Fire truck air horn: a chord of three low notes, two blasts.
  horn: () => [0, 0.8].forEach((delay) => [349, 440, 523].forEach((f, i) => tone("sawtooth", f * (1 + i * 0.002), 0.65, 0.07, { delay, lowpass: 1800, pan: 0.6 }))),
  // European ambulance: "nee-naw".
  ambulance: () => [0, 0.45, 0.9, 1.35].forEach((delay, i) => tone("sawtooth", i % 2 ? 770 : 960, 0.42, 0.06, { delay, lowpass: 2600, pan: 0.4 })),
  // Tape rewind: a quick whirring sweep.
  rewind: () => {
    burst({ from: 3200, to: 400, seconds: 0.55, volume: 0.35, q: 2 });
    for (let i = 0; i < 6; i++) tone("square", 1100 - i * 130, 0.1, 0.035, { delay: i * 0.07, to: 800 - i * 130 });
  },
  // A crowd cheers and claps, then a happy ambulance two-tone goes off.
  cheer: () => {
    burst({ from: 1200, to: 1600, seconds: 1.8, volume: 0.5, q: 0.6, swell: 0.3 });
    burst({ from: 700, to: 900, seconds: 1.8, volume: 0.35, q: 0.5, swell: 0.3 });
    crackles(34, 1.6, 0.35);
    [523, 659, 784].forEach((frequency, i) => tone("triangle", frequency, 0.35, 0.09, { delay: i * 0.09 }));
  },
  // The classic sad trombone: two sliding notes that droop.
  sad: () => {
    tone("sawtooth", 311, 0.45, 0.1, { lowpass: 900, to: 294 });
    tone("sawtooth", 277, 0.9, 0.1, { lowpass: 900, delay: 0.5, to: 220 });
    burst({ kind: "brown", filterType: "lowpass", from: 200, to: 80, seconds: 0.9, volume: 0.5 });
  },
  gameover: () => {
    [330, 294, 262, 196].forEach((frequency, i) => tone("sawtooth", frequency, 0.7, 0.1, { lowpass: 800, delay: i * 0.5, to: frequency * 0.96 }));
    burst({ kind: "brown", filterType: "lowpass", from: 120, to: 45, seconds: 2.6, volume: 1 });
  },
  // A short brass fanfare.
  win: () => {
    [[523, 659, 784], [523, 659, 784], [587, 740, 880], [659, 784, 1047]].forEach((chord, i) =>
      chord.forEach((frequency) => tone("sawtooth", frequency, i === 3 ? 1.1 : 0.22, 0.045, { delay: i * 0.24, lowpass: 2500, attack: 0.02 })));
    burst({ from: 1300, to: 1600, seconds: 2, volume: 0.35, q: 0.6, swell: 0.3, delay: 0.5 });
    crackles(30, 1.8, 0.3);
  },
};

// The dispatcher: the browser's own text-to-speech, with a radio squelch before and after.
let speaking = 0;
function say(text) {
  if (muted || !unlocked || !prefs().voice || !("speechSynthesis" in window)) return;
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
