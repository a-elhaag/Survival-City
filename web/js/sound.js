// All game sounds, made in the browser with Web Audio (no sound files).
// The mute choice is shared with the first page.
const KEY = "survival-city-muted";
let audio = null;
let unlocked = false; // true after the first click or key press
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
    runMusic();
  }, { capture: true });
}

// One tone that can glide from one pitch to another.
function tone(from, to, seconds, { type = "sine", volume = 0.15, delay = 0 } = {}) {
  const c = wake();
  const osc = c.createOscillator();
  const gain = c.createGain();
  const at = c.currentTime + delay;
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.linearRampToValueAtTime(to, at + seconds);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(gain).connect(c.destination);
  osc.start(at);
  osc.stop(at + seconds + 0.05);
}

// A burst of noise that fades out: low for a rumble, high for water or crackling fire.
function noise(seconds, frequency, volume = 0.3, delay = 0) {
  const c = wake();
  const buffer = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const source = c.createBufferSource();
  const filter = c.createBiquadFilter();
  const gain = c.createGain();
  source.buffer = buffer;
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(c.destination);
  source.start(c.currentTime + delay);
}

const siren = (volume = 0.09) =>
  [0, 0.4].forEach((delay) => {
    tone(650, 950, 0.4, { type: "sawtooth", volume, delay });
    tone(950, 650, 0.4, { type: "sawtooth", volume, delay: delay + 0.4 });
  });

const SOUNDS = {
  tick: () => tone(1200, 1500, 0.06, { type: "square", volume: 0.04 }),
  ding: () => (tone(1000, 1000, 0.25, { volume: 0.12 }), tone(1500, 1500, 0.35, { volume: 0.08, delay: 0.08 })),
  chime: () => [660, 880, 1320].forEach((note, i) => tone(note, note, 0.5, { type: "triangle", volume: 0.1, delay: i * 0.14 })),
  // A disaster has a sound of its own, plus a short alarm.
  Fire: () => {
    siren(0.07);
    [0, 0.15, 0.32, 0.5, 0.7].forEach((delay) => noise(0.25, 3500, 0.25, delay)); // crackling
  },
  Earthquake: () => {
    noise(1.6, 80, 1, 0);
    tone(55, 30, 1.4, { type: "triangle", volume: 0.3 });
    siren(0.06);
  },
  Flood: () => {
    noise(1.4, 700, 0.55, 0);
    tone(300, 150, 1.2, { volume: 0.1 });
    siren(0.06);
  },
  dispatch: () => siren(0.06),
  rewind: () => {
    for (let i = 0; i < 6; i++) tone(1100 - i * 130, 800 - i * 130, 0.1, { type: "square", volume: 0.05, delay: i * 0.07 });
  },
  cheer: () => [523, 659, 784, 1047].forEach((note, i) => tone(note, note, 0.3, { type: "triangle", volume: 0.13, delay: i * 0.11 })),
  sad: () => {
    tone(420, 180, 0.7, { type: "sawtooth", volume: 0.1 });
    noise(0.6, 150, 0.5);
  },
  gameover: () => {
    [330, 262, 196, 131].forEach((note, i) => tone(note, note * 0.97, 0.6, { type: "triangle", volume: 0.16, delay: i * 0.4 }));
    noise(1.8, 90, 0.8, 0.5);
  },
  win: () => [523, 659, 784, 1047, 1319, 1568].forEach((note, i) => tone(note, note, 0.4, { type: "triangle", volume: 0.13, delay: i * 0.13 })),
};

// ---- Music and engine hum: both go through one master volume that the mute button controls ----
let master = null;
const loudness = () => {
  const c = wake();
  if (!master) {
    master = c.createGain();
    master.connect(c.destination);
  }
  master.gain.value = muted ? 0 : 1;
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
  if (song.next < audio.currentTime) song.next = audio.currentTime + 0.05;
  while (song.next < audio.currentTime + 0.4) {
    const step = song.step;
    const chord = (song.night ? NIGHT : DAY)[(step >> 4) % 4];
    const at = song.next;
    if (step % 4 === 0) note(hz(chord[0] - 12), at, beat * 1.7, "triangle", 0.2); // bass
    note(hz(chord[(step * 2 + (step >> 3)) % 3] + 12), at, eighth * 0.9, "square", 0.025 + 0.02 * song.intensity); // arpeggio
    if (song.intensity > 0.25 && step % 2 === 1) drum(at, 8000, 0.05, 0.05); // hi-hat
    if (song.intensity > 0.5 && step % 4 === 0) drum(at, 140, 0.18, 0.35); // kick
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
  // How many vehicles are out, from 0 to 1.
  engine(level) {
    setEngine(level);
  },
  play(name) {
    if (!muted && unlocked && SOUNDS[name]) SOUNDS[name]();
  },
  get muted() {
    return muted;
  },
  toggle() {
    muted = !muted;
    localStorage.setItem(KEY, muted ? "1" : "0");
    if (master) master.gain.value = muted ? 0 : 1;
    if (!muted) SOUNDS.tick();
    return muted;
  },
};
