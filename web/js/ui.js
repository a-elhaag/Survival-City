import { state, UNIT_TYPES, startGame, dayProgress, timeSurvived, dayName, units, stars, tick, waitingAt, rescued, teamHome, canUndo, PLANS, setPlan, rescueOrder } from "./api.js";
import { createCity } from "./city.js";
import { request, subscribe, ready } from "./engine.js";
import { sound } from "./sound.js";
import { createChooser } from "./chooser.js";

const $ = (id) => document.getElementById(id);
// Pressing a district with a call opens the card where the player picks the team.
const canRequest = (district) => !paused && Boolean(waitingAt(district));
const city = createCity($("view"), { canHelp: canRequest, onBuildingClick });
const chooser = createChooser($("app"), { onSend: dispatchTo });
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
  set("hearts", `Lives ${state.hearts}`);
  $("undo").disabled = !canUndo();
  set("combo", `Combo x${state.combo}`);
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
      note: incident.assigned ? "Rescuing…" : `#${order.indexOf(incident) + 1} Help! · ${incident.people} trapped`,
      urgent: !incident.assigned && danger > 0.65,
    };
  }));
  chooser.update();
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

// What HQ says about the day. danger: people who were not reached.
function hqMessage(danger, lost, count) {
  const people = `${danger} ${danger === 1 ? "person" : "people"}`;
  if (lost) return `Critical situation, Commander. ${people} did not get help in time.`;
  if (danger) return `Good effort, Commander, but ${people} ${danger === 1 ? "is" : "are"} still in danger.`;
  if (count === 3) return "Excellent response! Your teams controlled every emergency.";
  return "Well done, Commander. Everyone got help.";
}

const item = (tag, props) => Object.assign(document.createElement(tag), props);

function showEnd() {
  const count = stars();
  const lost = !state.hearts;
  const danger = Math.max(0, state.calls.reduce((total, call) => total + call.people, 0) - state.saved);
  const newBest = state.score > best() && state.score > 0;
  $("screen").classList.toggle("over", lost);
  $("screen").classList.toggle("win", !lost);
  sound.music(false);
  sound.play(lost ? "gameover" : "win");
  sound.say(lost ? "Game over. The city needed you." : "Day complete. Well done, commander.");
  // The title slams in letter by letter.
  const words = lost ? ["GAME", "OVER"] : ["DAY", "COMPLETE!"];
  $("title").replaceChildren(...words.map((word, w) => {
    const line = item("span", { className: "t-line" });
    line.append(...[...word].map((letter, i) => item("span", { className: "t-letter", textContent: letter, style: `animation-delay:${(0.15 + w * 0.3 + i * 0.05).toFixed(2)}s` })));
    return line;
  }));
  set("outcome", lost ? "Mission Failed" : danger ? "Partial Success" : "Mission Completed");
  $("outcome").className = `rp-outcome ${lost ? "bad" : danger ? "warn" : "good"}`;
  set("end-sub", hqMessage(danger, lost, count));

  // Stars come from the score; the line under them says why.
  const starBox = $("stars");
  starBox.setAttribute("aria-label", `Rating: ${count} of 3`);
  starBox.replaceChildren(...[0, 1, 2].map((i) => item("span", { className: i < count ? "star on" : "star", textContent: "★" })));
  starBox.hidden = false;
  if (count) setTimeout(() => sound.play("ding"), 500);
  set("why", [
    "No star yet: reach 400 points for the first one.",
    "Basic performance: 400 points reached. Next star at 700.",
    "Good performance: 700 points reached. Next star at 1000.",
    "Excellent performance: 1000 points reached.",
  ][count]);

  countUp("end-score", state.score);
  countUp("end-time", Math.round(timeSurvived()), "s");
  $("newbest").hidden = !newBest;
  set("start", "Play again");
  $("exit").hidden = false;
  fallingBits(lost);
  if (state.score > best()) localStorage.setItem(BEST, state.score);
  $("screen").hidden = false;
  $("screen").querySelector(".card").scrollTop = 0;
}

// Garage panel: build units (Factory) and add equipment (Decorator).
// Garage: add a vehicle (POST /api/units) and see how many of each are at home.
function drawGarage() {
  if ($("garage").hidden) return;
  $("build").replaceChildren(...Object.entries(UNIT_TYPES).map(([type, name]) => {
    const button = Object.assign(document.createElement("button"), { className: "create", textContent: `Add ${name}` });
    button.onclick = async () => {
      try {
        await request("POST", "/api/units", { type, upgrades: [] }); // Factory: the garage builds it
        $("said").textContent = `New ${name} is ready.`;
        $("said").classList.remove("full");
      } catch (error) {
        // The server answers with JSON text: show words a player understands instead.
        const full = /full/i.test(error.message);
        $("said").textContent = full ? "Garage full" : "Could not add the vehicle. Please try again.";
        $("said").classList.toggle("full", full);
      }
      drawGarage();
      render();
    };
    return button;
  }));
  $("fleet").replaceChildren(...Object.entries(UNIT_TYPES).map(([type, name]) => {
    const mine = state.garage.filter((unit) => unit.type === type);
    const out = mine.filter((unit) => unit.busy).length;
    const row = document.createElement("tr");
    for (const text of [name, mine.length - out, out]) row.append(Object.assign(document.createElement("td"), { textContent: text }));
    return row;
  }));
  $("total").textContent = `${state.garage.length} vehicles`;
}
$("menu").addEventListener("click", () => {
  $("garage").hidden = !$("garage").hidden;
  drawGarage();
  drawLog();
});

// Observer: the screen is one more listener. It shows an alert card and keeps the event log fresh.
const ALERTS = { disaster: "Disaster alert", lost: "Too late", rescue: "Rescue done", dispatch: "Team dispatched", undo: "Order undone" };
// The big game-style announcement across the screen, like "FIRE! DISTRICT D5".
const SPLASH = {
  Fire: { color: "#ff6a00", word: "FIRE!" },
  Flood: { color: "#1e90ff", word: "FLOOD!" },
  Earthquake: { color: "#b8864b", word: "EARTHQUAKE!" },
  rescue: { color: "#22c55e", word: "RESCUED!" },
  lost: { color: "#e11d2e", word: "TOO LATE!" },
};
function showSplash(event) {
  const kind = event.kind === "disaster" ? SPLASH[event.type] : SPLASH[event.kind];
  if (!kind) return;
  let sub = event.text;
  if (event.kind === "disaster") {
    const people = event.people ?? state.incidents.find((item) => item.district === event.district)?.people;
    sub = `${event.severe ? "SEVERE · " : ""}DISTRICT ${event.district}${people ? ` · ${people} TRAPPED` : ""}`;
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
    body.append(Object.assign(document.createElement("b"), { textContent: alert }), Object.assign(document.createElement("span"), { textContent: event.text }));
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
  chooser.open(district);
}

async function dispatchTo(district, team) {
  let sent;
  try {
    sent = await request("POST", "/api/dispatch", { district, team }); // Command: the order is stored
  } catch (error) {
    city.popup(district, error.message, true);
    return;
  }
  const incident = state.incidents.find((item) => item.id === sent.incident.id);
  render();
  drawGarage();
  const upgrades = {};
  for (const unit of sent.units) {
    const kind = unit.type === "FireTruck" ? "fire" : unit.type.toLowerCase();
    if (kind in upgrades) upgrades.extra = kind; // a severe call: a second vehicle of this kind follows
    else upgrades[kind] = unit.upgrades;
  }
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
});

// Best score is kept in this browser only (the first page shows it too).
const BEST = "survival-city-best";
const best = () => Number(localStorage.getItem(BEST)) || 0;

function begin() {
  setPaused(false);
  sound.music(true);
  city.reset();
  chooser.close();
  $("said").textContent = "";
  startGame();
  drawGarage();
  $("screen").hidden = true;
  $("exit").hidden = true;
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
  "Noon": "Noon: more disasters at once!",
  "Evening": "Evening: the city is getting busier!",
  "Night": "Night falls: last stretch, hold on!",
};
let lastName = "";
let ending = false;

// Pause and resume: the clock, the vehicles, the sounds and the countdowns all stand still.
let paused = false;
function setPaused(on) {
  if (on === paused || (on && state.phase !== "playing")) return;
  paused = on;
  if (on) chooser.close();
  city.pause(on);
  sound.pause(on);
  $("paused").hidden = !on;
  $("pause").classList.toggle("paused", on); // shows the play icon
  $("pause").setAttribute("aria-label", on ? "Resume" : "Pause");
  $("pause").title = on ? "Resume (P)" : "Pause (P)";
}
$("pause").addEventListener("click", (event) => { event.stopPropagation(); setPaused(!paused); });
$("resume").addEventListener("click", () => setPaused(false));
$("pause-exit").addEventListener("click", () => { location.href = startPage(); });
addEventListener("keydown", (event) => {
  if (event.key === "Escape" && chooser.isOpen()) chooser.close();
  else if (event.key === "Escape" || event.key.toLowerCase() === "p") setPaused(!paused);
});

function frame(now) {
  // A hidden tab pauses the game instead of eating the clock.
  const delta = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
  last = now;
  if (state.phase === "playing" && !paused) {
    for (const district of tick(delta)) {
      city.collapse(district);
      city.popup(district, "Too late", true);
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
// The three-lines button slides the menu in and out.
const drawer = $("drawer");
function showMenu(open) {
  drawer.classList.toggle("shut", !open);
  $("more").setAttribute("aria-expanded", String(open));
}
$("more").addEventListener("click", (event) => {
  event.stopPropagation();
  panel.classList.add("shut");
  showMenu(drawer.classList.contains("shut"));
});
document.addEventListener("click", () => showMenu(false));
$("gear").addEventListener("click", (event) => {
  event.stopPropagation();
  drawSettings();
  showMenu(false);
  panel.classList.toggle("shut");
});
panel.addEventListener("click", (event) => event.stopPropagation());
document.addEventListener("click", () => panel.classList.add("shut"));
$("s-sound").addEventListener("click", () => { sound.setMuted(!sound.muted); drawSettings(); });
$("s-volume").addEventListener("input", (event) => saveSettings({ ...settings(), volume: event.target.value / 100 }));
for (const [id, key] of [["s-music", "music"], ["s-effects", "effects"], ["s-voice", "voice"], ["s-flash", "flashes"]]) {
  $(id).addEventListener("click", () => { saveSettings({ ...settings(), [key]: settings()[key] === false }); drawSettings(); });
}
$("g-close").addEventListener("click", () => { $("garage").hidden = true; });
$("s-close").addEventListener("click", () => panel.classList.add("shut"));
$("s-quit").addEventListener("click", () => { location.href = startPage(); });
