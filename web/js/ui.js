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
  set("combo", `Combo x${state.combo}`);
  $("combo").hidden = state.combo < 2;
  drawPlaybook();
  const order = rescueOrder();
  city.setIncidents(state.incidents.map((incident) => {
    const danger = 1 - incident.left / incident.total; // 0 just started, 1 too late
    return {
      ...incident,
      danger,
      note: incident.assigned ? "Rescuing…" : `#${order.indexOf(incident) + 1} ${requested.has(incident.district) ? "Team coming soon" : "Help!"} ${incident.people} trapped`,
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

function showEnd() {
  const count = stars();
  const lost = !state.hearts;
  $("screen").classList.toggle("over", lost);
  set("title", lost ? "GAME OVER" : "You kept the city safe all day!");
  sound.music(false);
  sound.play(lost ? "gameover" : "win");
  sound.say(lost ? "Game over. The city needed you." : "Day complete. Well done, commander.");
  set("stars", "⭐".repeat(count) + "☆".repeat(3 - count));
  set("text", `${lost ? "Too many places were left without help. " : ""}${state.score} points · ${state.saved} people saved`);
  set("start", "▶ Play again");
  $("exit").hidden = false;
  $("ask").hidden = false;
  if (state.score > best()) localStorage.setItem(BEST, state.score);
  $("stars").hidden = false;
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
const ALERT_TITLES = { disaster: "🚨 Disaster alert", lost: "💔 Too late", rescue: "✅ Rescue done", dispatch: "🚒 Team dispatched", undo: "⏪ Order undone" };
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
    if (!ALERT_TITLES[event.kind]) return;
    const card = document.createElement("div");
    card.className = `alert ${event.kind}`;
    card.append(Object.assign(document.createElement("b"), { textContent: ALERT_TITLES[event.kind] }), event.text);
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
      card.append(chips);
    }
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
async function serve() {
  if (serving) return;
  serving = true;
  while (requested.size && canHelp(rescueOrder()[0]?.district)) {
    const order = rescueOrder();
    const next = order[0];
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
  const flash = $("rewind");
  flash.classList.remove("play");
  void flash.offsetWidth; // lets the animation start again
  flash.classList.add("play");
  render();
  drawGarage();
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
$("exit").addEventListener("click", () => { location.href = "start.html"; }); // back to the first page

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
$("pause-exit").addEventListener("click", () => { location.href = "start.html"; });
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
      announce(`💔 ${district} was lost!`, true);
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

// The game starts from the first page (start.html). Opening this page directly goes there.
if (new URLSearchParams(location.search).has("play")) ready.then(begin);
else location.replace("start.html");

// Sound on / off
// ---- Settings panel (the same choices as on the first page) ----
const SETTINGS_KEY = "survival-city-settings";
const DEFAULTS = { volume: 1, music: true, effects: true, voice: true, flashes: true };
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
$("s-quit").addEventListener("click", () => { location.href = "start.html"; });

const soundButton = $("sound");
const showSound = () => (soundButton.textContent = sound.muted ? "🔇" : "🔊");
showSound();
soundButton.addEventListener("click", () => {
  sound.toggle();
  showSound();
});
