import { state, UNIT_TYPES, UPGRADES, describe, startGame, dayProgress, dayName, units, stars, tick, canHelp, rescued, teamHome, canUndo, PLANS, setPlan, rescueOrder } from "./api.js";
import { createCity } from "./city.js";
import { request, subscribe, ready } from "./engine.js";
import { sound } from "./sound.js";

const $ = (id) => document.getElementById(id);
// Pressing a building asks for help. Waiting calls are served by priority (the current playbook),
// so the neediest place always gets the next free team, and the pressed one follows.
const requested = new Set();
const canRequest = (district) => state.phase === "playing" && !paused && !requested.has(district) &&
  state.incidents.some((incident) => incident.district === district && !incident.assigned);
const city = createCity($("view"), { canHelp: canRequest, onBuildingClick });
let last = null;

function set(id, text) {
  if ($(id).textContent !== String(text)) $(id).textContent = text;
}

function render() {
  set("saved", state.saved);
  set("incidents", state.incidents.length);
  set("units", units());
  set("score", state.score);
  set("time", dayName());
  city.setDay(dayProgress());
  // Music gets tenser with more disasters; the engine hum follows the vehicles that are out.
  const out = state.phase === "playing" ? state.garage.filter((unit) => unit.busy).length : 0;
  sound.tension(state.incidents.length / 4, dayProgress() > 0.6);
  sound.hazards(state.phase === "playing" && state.incidents.some((i) => i.type === "Fire"), state.phase === "playing" && state.incidents.some((i) => i.type === "Flood"));
  sound.engine(out ? 0.3 + 0.7 * Math.min(1, out / 9) : 0);
  set("hearts", "❤️".repeat(state.hearts) + "🤍".repeat(3 - state.hearts));
  $("undo").disabled = !canUndo();
  set("combo", `🔥 Combo x${state.combo}`);
  $("combo").hidden = state.combo < 2;
  drawPlaybook();
  $("vignette").classList.toggle("on", state.phase === "playing" && !paused && settings().flashes !== false && state.incidents.some((incident) => !incident.assigned && 1 - incident.left / incident.total > 0.65));
  const order = rescueOrder();
  city.setIncidents(state.incidents.map((incident) => {
    const danger = 1 - incident.left / incident.total; // 0 just started, 1 too late
    return {
      ...incident,
      danger,
      seconds: Math.max(0, Math.ceil(incident.left)),
      note: incident.assigned ? "Rescuing…" : `#${order.indexOf(incident) + 1} ${requested.has(incident.district) ? "Team coming" : "Help!"} · ${incident.people} trapped`,
      urgent: !incident.assigned && danger > 0.65,
    };
  }));
}

// Strategy: three playbook cards. The chosen one lifts, and the rescue order re-sorts.
let shownOrder = "";
function drawPlaybook() {
  const cards = $("cards");
  if (!cards.children.length) {
    for (const [key, plan] of Object.entries(PLANS)) {
      const card = document.createElement("button");
      card.className = "card-plan";
      card.dataset.plan = key;
      card.innerHTML = `<b>${plan.name}</b><span>${plan.note}</span>`;
      card.onclick = async () => { await request("POST", "/api/plan", { plan: key }); render(); };
      cards.append(card);
    }
  }
  for (const card of cards.children) card.classList.toggle("on", card.dataset.plan === state.plan);
  const names = rescueOrder().map((incident) => incident.district);
  const key = names.join(">") + "|" + state.plan;
  if (key !== shownOrder) {
    shownOrder = key;
    $("order").replaceChildren(...names.map((name, i) => Object.assign(document.createElement("span"), { textContent: `${i + 1}. ${name}` })));
  }
}

// ---- The end screen: stats count up, stars pop in one by one, embers or confetti fall ----
const RANKS = ["Rookie Commander", "Field Officer", "Chief Commander", "Legendary Hero"];
const LOSE_LINES = [
  "The sirens fell silent. The city needed you.",
  "Too many calls went unanswered. Even heroes have bad days.",
  "The city is in ruins... but every great commander rises again.",
];
const WIN_LINES = [
  "Every light is still on. Thank you, commander.",
  "A whole day, and the city is still standing!",
  "You kept the city safe from morning to night.",
];
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

function countUp(id, to, suffix = "", ms = 1100) {
  const element = $(id);
  const start = performance.now();
  (function step(now) {
    const t = Math.min(1, (now - start) / ms);
    element.textContent = Math.round(to * (1 - (1 - t) ** 3)) + suffix; // slows down near the end
    if (t < 1) requestAnimationFrame(step);
  })(start);
}

// Falling embers when the city is lost, confetti when it is saved.
function fallingBits(lost) {
  const holder = $("endfx");
  holder.replaceChildren();
  holder.className = `fx ${lost ? "embers" : "confetti"}`;
  const colors = ["#ffd400", "#ff5a5f", "#3da5ff", "#59d98e", "#ff9f1c", "#c77dff"];
  for (let i = 0; i < 46; i++) {
    const bit = document.createElement("span");
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.animationDuration = `${(lost ? 4 : 3) + Math.random() * 4}s`;
    bit.style.animationDelay = `${-Math.random() * 6}s`;
    bit.style.setProperty("--size", `${lost ? 3 + Math.random() * 5 : 6 + Math.random() * 7}px`);
    if (!lost) bit.style.background = colors[i % colors.length];
    holder.append(bit);
  }
}

function showEnd() {
  const count = stars();
  const lost = !state.hearts;
  const newBest = state.score > best() && state.score > 0;
  $("screen").classList.toggle("over", lost);
  $("screen").classList.toggle("win", !lost);
  sound.music(false);
  sound.play(lost ? "gameover" : "win");
  sound.say(lost ? "Game over. The city needed you." : "Day complete. Well done, commander.");
  set("end-emoji", lost ? "🏚️" : count === 3 ? "👑" : "🏙️");
  // The title slams in letter by letter.
  const words = lost ? ["GAME", "OVER"] : ["DAY", "COMPLETE!"];
  $("title").replaceChildren(...words.map((word, w) => {
    const line = document.createElement("span");
    line.className = "t-line";
    line.append(...[...word].map((letter, i) => Object.assign(document.createElement("span"), { className: "t-letter", textContent: letter, style: `animation-delay:${(0.15 + w * 0.5 + i * 0.07).toFixed(2)}s` })));
    return line;
  }));
  set("rank", `Rank: ${RANKS[count]}`);
  set("end-sub", pickOne(lost ? LOSE_LINES : WIN_LINES));
  countUp("end-score", state.score);
  countUp("end-saved", state.saved);
  countUp("end-time", Math.round(dayProgress() * 120), "s");
  // Stars pop in one at a time, each with a little tick.
  const starBox = $("stars");
  starBox.replaceChildren(...[0, 1, 2].map((i) => {
    const star = Object.assign(document.createElement("span"), { textContent: i < count ? "★" : "☆" });
    star.className = i < count ? "star on" : "star";
    star.style.animationDelay = `${0.5 + i * 0.35}s`;
    if (i < count) setTimeout(() => sound.play("ding"), (0.5 + i * 0.35) * 1000);
    return star;
  }));
  starBox.hidden = false;
  $("newbest").hidden = !newBest;
  set("start", "▶ Play again");
  $("exit").hidden = false;
  $("ask").hidden = false;
  fallingBits(lost);
  if (state.score > best()) localStorage.setItem(BEST, state.score);
  $("screen").hidden = false;
}

// Garage panel: build units (Factory) and add equipment (Decorator).
// Garage: pick a unit type and its equipment, then press Create Unit (POST /api/units).
const choice = { type: "Ambulance", upgrades: [] };
function drawGarage() {
  const panel = $("garage");
  if (panel.hidden) return;
  const make = (text, className, onclick) => Object.assign(document.createElement("button"), { textContent: text, className, onclick });
  const row = (title, items) => {
    const box = document.createElement("div");
    const label = Object.assign(document.createElement("small"), { textContent: title });
    const line = document.createElement("div");
    line.className = "chips";
    line.append(...items);
    box.append(label, line);
    return box;
  };
  $("build").replaceChildren(
    row("Unit type", Object.entries(UNIT_TYPES).map(([type, name]) =>
      make(name, choice.type === type ? "on" : "", () => { choice.type = type; drawGarage(); }))),
    row("Equipment", UPGRADES.map((name) =>
      make(name, choice.upgrades.includes(name) ? "on" : "", () => {
        choice.upgrades = choice.upgrades.includes(name) ? choice.upgrades.filter((one) => one !== name) : [...choice.upgrades, name];
        drawGarage();
      }))),
    make("Create Unit", "create", async () => {
      try {
        await request("POST", "/api/units", choice);
      } catch (error) {
        console.warn(error.message);
      }
      drawGarage();
      serve(); // the new unit may complete a team for a waiting call
      render();
    }),
  );
  $("fleet").replaceChildren(...state.garage.map((unit) => {
    const item = document.createElement("li");
    item.textContent = describe(unit) + (unit.busy ? " · on mission" : "");
    return item;
  }));
}
$("menu").addEventListener("click", () => {
  $("garage").hidden = !$("garage").hidden;
  drawGarage();
  drawLog();
});

// Observer: the screen is one more listener. It shows an alert card and keeps the event log fresh.
const ALERTS = { disaster: ["🚨", "Disaster alert"], lost: ["💔", "Too late"], rescue: ["✅", "Rescue done"], dispatch: ["🚒", "Team dispatched"], undo: ["⏪", "Order undone"] };
// The big game-style announcement across the screen, like "FIRE! DISTRICT D5".
const SPLASH = {
  Fire: { color: "#ff6a00", icon: "🔥", word: "FIRE!" },
  Flood: { color: "#1e90ff", icon: "🌊", word: "FLOOD!" },
  Earthquake: { color: "#b8864b", icon: "🏚️", word: "EARTHQUAKE!" },
  rescue: { color: "#22c55e", icon: "🏆", word: "RESCUED!" },
  lost: { color: "#e11d2e", icon: "💔", word: "TOO LATE!" },
};
function showSplash(event) {
  const kind = event.kind === "disaster" ? SPLASH[event.type] : SPLASH[event.kind];
  if (!kind) return;
  let sub = event.text;
  if (event.kind === "disaster") {
    const people = event.people ?? state.incidents.find((item) => item.district === event.district)?.people;
    sub = `DISTRICT ${event.district}${people ? ` · ${people} TRAPPED` : ""}`;
  } else if (event.kind === "lost") {
    sub = `${event.district ?? "A DISTRICT"} WAS LOST`.toUpperCase();
  } else {
    sub = String(event.text).toUpperCase();
  }
  const splash = $("splash");
  splash.style.setProperty("--c", kind.color);
  splash.replaceChildren(
    Object.assign(document.createElement("div"), { className: "s-word", textContent: kind.word }),
    Object.assign(document.createElement("div"), { className: "s-sub", textContent: sub }),
  );
  splash.classList.remove("show");
  void splash.offsetWidth;
  splash.classList.add("show");
  // A coloured flash over the whole screen, and the ground shakes for an earthquake.
  if (settings().flashes === false) return;
  const flash = $("screenflash");
  flash.style.setProperty("--c", kind.color);
  flash.classList.remove("on");
  void flash.offsetWidth;
  flash.classList.add("on");
  if (event.type === "Earthquake") {
    $("app").classList.remove("quake");
    void $("app").offsetWidth;
    $("app").classList.add("quake");
  }
}
const DISASTER_ICONS = { Fire: "🔥", Flood: "🌊", Earthquake: "🏚️" };
// Each kind of event has its own sound.
const EVENT_SOUNDS = { dispatch: "dispatch", undo: "rewind", rescue: "cheer", lost: "sad", unit: "ding", plan: "tick" };
subscribe((event) => {
  {
    sound.play(event.kind === "disaster" ? event.type : EVENT_SOUNDS[event.kind]);
    // The dispatcher reads out each new disaster.
    if (event.kind === "disaster" && event.district) {
      sound.say(`${event.type} in district ${event.district.replace("D", "")}. ${event.people ?? "Several"} people trapped.`);
    }
    drawLog();
    showSplash(event);
    const alert = ALERTS[event.kind];
    if (!alert) return;
    const card = document.createElement("div");
    card.className = `alert ${event.kind}`;
    const body = document.createElement("div");
    body.className = "a-body";
    body.append(Object.assign(document.createElement("b"), { textContent: alert[1] }), Object.assign(document.createElement("span"), { textContent: event.text }));
    if (event.kind === "disaster") {
      const chips = document.createElement("div");
      chips.className = "chips";
      (event.notified ?? []).forEach((name, i) => {
        const chip = document.createElement("span");
        chip.textContent = `${name} notified`;
        chip.title = event.reactions?.[i] ?? "";
        chip.style.animationDelay = `${0.4 + i * 0.35}s`;
        chips.append(chip);
      });
      body.append(chips);
    }
    card.append(Object.assign(document.createElement("div"), { className: "a-code", textContent: event.district ?? "HQ" }), body, Object.assign(document.createElement("i"), { className: "a-timer" }));
    $("alerts").prepend(card);
    setTimeout(() => card.remove(), 5000);
    while ($("alerts").children.length > 4) $("alerts").lastChild.remove();
  }
});

function drawLog() {
  if ($("garage").hidden) return;
  $("log").replaceChildren(...state.log.slice(-10).reverse().map((event) =>
    {
    const line = Object.assign(document.createElement("li"), { className: event.kind });
    line.append(Object.assign(document.createElement("small"), { textContent: `${event.at}s` }), event.text);
    return line;
  }));
}

function onBuildingClick(district) {
  requested.add(district);
  render();
  serve();
}

// Sends free teams to waiting calls. The highest priority incident always goes first,
// even if the player pressed a different building; the pressed ones follow in priority order.
// `recalled` is a district whose order was just undone: the freed team must not go straight back there.
async function serve(recalled) {
  if (serving) return;
  serving = true;
  const queue = () => rescueOrder().filter((incident) => incident.district !== recalled);
  while (requested.size && canHelp(queue()[0]?.district)) {
    const next = queue()[0];
    if (next.district !== [...requested][0] && !requested.has(next.district)) {
      city.popup(next.district, "Most in need: going first");
    }
    requested.delete(next.district);
    await dispatchTo(next.district);
  }
  for (const district of [...requested]) {
    if (!state.incidents.some((incident) => incident.district === district && !incident.assigned)) requested.delete(district);
  }
  serving = false;
}
let serving = false;

async function dispatchTo(district) {
  let sent;
  try {
    sent = await request("POST", "/api/dispatch", { district }); // Command: the order is stored
  } catch (error) {
    console.warn(error.message);
    return;
  }
  const incident = state.incidents.find((item) => item.id === sent.incident.id);
  render();
  drawGarage();
  const upgrades = {};
  sent.units.forEach((unit) => (upgrades[unit.type === "FireTruck" ? "fire" : unit.type.toLowerCase()] = unit.upgrades));
  city.rescue(district, upgrades, {
    onRescued() {
      const points = rescued(incident);
      const extra = incident.bonus.map(([name]) => name).join(" + ");
      city.popup(district, `+${points}${extra ? " · " + extra : ""}`);
      render();
    },
    onHome() {
      teamHome(incident.crew);
      render();
      drawGarage();
      serve(); // a team is free again: the next waiting call goes
    },
  });
  render();
}

$("undo").addEventListener("click", async () => {
  let undone;
  try {
    undone = await request("POST", "/api/undo"); // Command: reverse the newest order
  } catch (error) {
    console.warn(error.message);
    return;
  }
  city.undo(undone.incident.district);
  if (settings().flashes !== false) {
    const flash = $("rewind");
    flash.classList.remove("play");
    void flash.offsetWidth; // lets the animation start again
    flash.classList.add("play");
  }
  render();
  drawGarage();
  serve(undone.incident.district); // the team is free again for the calls still waiting
});

// Best score is kept in this browser only (the first page shows it too).
const BEST = "survival-city-best";
const best = () => Number(localStorage.getItem(BEST)) || 0;

function begin() {
  setPaused(false);
  sound.music(true);
  city.reset();
  requested.clear();
  startGame();
  drawGarage();
  $("screen").hidden = true;
  $("exit").hidden = true;
  $("ask").hidden = true;
  render();
}
$("start").addEventListener("click", begin);
$("exit").addEventListener("click", () => { location.href = startPage(); }); // back to the first page

// A short announcement in the middle of the screen.
function announce(text, bad = false) {
  const banner = $("banner");
  banner.textContent = text;
  banner.classList.toggle("bad", bad);
  banner.classList.remove("show");
  void banner.offsetWidth;
  banner.classList.add("show");
}
const HURT = () => {
  if (settings().flashes === false) return;
  const app = $("app");
  app.classList.remove("hurt");
  void app.offsetWidth;
  app.classList.add("hurt");
};
const WAVES = {
  "☀️ Noon": "☀️ Noon: more disasters at once!",
  "🌇 Evening": "🌇 Evening: the city is getting busier!",
  "🌙 Night": "🌙 Night falls: last stretch, hold on!",
};
let lastName = "";
let ending = false;

// Pause and resume: the clock, the vehicles, the sounds and the countdowns all stand still.
let paused = false;
function setPaused(on) {
  if (on === paused || (on && state.phase !== "playing")) return;
  paused = on;
  city.pause(on);
  sound.pause(on);
  $("paused").hidden = !on;
  $("pause").textContent = on ? "▶" : "⏸";
  $("pause").title = on ? "Resume (P)" : "Pause (P)";
}
$("pause").addEventListener("click", (event) => { event.stopPropagation(); setPaused(!paused); });
$("resume").addEventListener("click", () => setPaused(false));
$("pause-exit").addEventListener("click", () => { location.href = startPage(); });
addEventListener("keydown", (event) => {
  if (event.key === "Escape" || event.key.toLowerCase() === "p") setPaused(!paused);
});

function frame(now) {
  // A hidden tab pauses the game instead of eating the clock.
  const delta = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
  last = now;
  if (state.phase === "playing" && !paused) {
    for (const district of tick(delta)) {
      city.collapse(district);
      city.popup(district, "Too late 💔", true);
      HURT();
    }
    render();
    const name = dayName();
    if (name !== lastName) {
      if (WAVES[name]) {
        announce(WAVES[name]);
        sound.play("chime");
      }
      lastName = name;
    }
    if (state.phase === "over" && !ending) {
      // The ruins stay on screen for a moment before the end card.
      ending = true;
      setTimeout(() => {
        city.reset();
        showEnd();
        ending = false;
      }, state.hearts ? 400 : 2600);
    }
  }
  requestAnimationFrame(frame);
}

render();
requestAnimationFrame(frame);

// The first page, keeping options such as ?engine= for the way back.
function startPage() {
  const options = new URLSearchParams(location.search);
  options.delete("play");
  return options.size ? `start.html?${options}` : "start.html";
}

// The game starts from the first page (start.html). Opening this page directly goes there.
if (new URLSearchParams(location.search).has("play")) ready.then(begin);
else location.replace(startPage());

// Sound on / off
// ---- Settings panel (the same choices as on the first page) ----
const SETTINGS_KEY = "survival-city-settings";
const DEFAULTS = { volume: 0.8, music: true, effects: true, voice: true, flashes: true };
function settings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") }; } catch { return { ...DEFAULTS }; }
}
function saveSettings(next) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  localStorage.setItem("survival-city-volume", String(next.volume));
  sound.refresh();
}
function drawSettings() {
  const now = settings();
  $("s-sound").classList.toggle("on", !sound.muted);
  $("s-volume").value = Math.round(now.volume * 100);
  for (const [id, key] of [["s-music", "music"], ["s-effects", "effects"], ["s-voice", "voice"], ["s-flash", "flashes"]]) {
    $(id).classList.toggle("on", now[key] !== false);
  }
}
const panel = $("settings");
$("gear").addEventListener("click", (event) => {
  event.stopPropagation();
  drawSettings();
  panel.classList.toggle("shut");
});
panel.addEventListener("click", (event) => event.stopPropagation());
document.addEventListener("click", () => panel.classList.add("shut"));
$("s-sound").addEventListener("click", () => { sound.setMuted(!sound.muted); showSound(); drawSettings(); });
$("s-volume").addEventListener("input", (event) => saveSettings({ ...settings(), volume: event.target.value / 100 }));
for (const [id, key] of [["s-music", "music"], ["s-effects", "effects"], ["s-voice", "voice"], ["s-flash", "flashes"]]) {
  $(id).addEventListener("click", () => { saveSettings({ ...settings(), [key]: settings()[key] === false }); drawSettings(); });
}
$("s-reset").addEventListener("click", () => { saveSettings({ ...DEFAULTS }); sound.setMuted(false); showSound(); drawSettings(); });
$("s-quit").addEventListener("click", () => { location.href = startPage(); });

const soundButton = $("sound");
const showSound = () => (soundButton.textContent = sound.muted ? "🔇" : "🔊");
showSound();
soundButton.addEventListener("click", () => {
  sound.toggle();
  showSound();
});
