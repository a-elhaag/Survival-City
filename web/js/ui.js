import { state, UNIT_TYPES, UPGRADES, buildUnit, upgradeUnit, describe, startGame, dayProgress, dayName, units, stars, tick, canHelp, sendTeam, rescued, teamHome, canUndo, undoLast, PLANS, setPlan, rescueOrder, attach } from "./api.js";
import { createCity } from "./city.js";

const $ = (id) => document.getElementById(id);
const city = createCity($("view"), { canHelp, onBuildingClick });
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
      note: incident.assigned ? "Rescuing…" : `#${order.indexOf(incident) + 1} Help! ${incident.people} trapped`,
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
      card.onclick = () => { setPlan(key); render(); };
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
  set("title", state.hearts ? "You kept the city safe all day!" : "The city needed you");
  set("stars", "⭐".repeat(count) + "☆".repeat(3 - count));
  set("text", `${state.score} points · ${state.saved} people saved`);
  set("start", "Play again");
  $("stars").hidden = false;
  $("screen").hidden = false;
}

// Garage panel: build units (Factory) and add equipment (Decorator).
function drawGarage() {
  const panel = $("garage");
  if (panel.hidden) return;
  $("build").replaceChildren(...Object.entries(UNIT_TYPES).map(([type, name]) => {
    const button = document.createElement("button");
    button.textContent = "+ " + name;
    button.onclick = () => { buildUnit(type); drawGarage(); };
    return button;
  }));
  $("fleet").replaceChildren(...state.garage.map((unit) => {
    const row = document.createElement("li");
    const title = document.createElement("b");
    title.textContent = describe(unit) + (unit.busy ? " · on mission" : "");
    const chips = document.createElement("div");
    chips.className = "chips";
    for (const name of UPGRADES) {
      const chip = document.createElement("button");
      chip.textContent = name;
      chip.className = unit.upgrades.includes(name) ? "on" : "";
      chip.onclick = () => { upgradeUnit(unit.id, name); drawGarage(); };
      chips.append(chip);
    }
    row.append(title, chips);
    return row;
  }));
}
$("menu").addEventListener("click", () => {
  $("garage").hidden = !$("garage").hidden;
  drawGarage();
  drawLog();
});

// Observer: the screen is one more listener. It shows an alert card and keeps the event log fresh.
const ALERT_TITLES = { disaster: "🚨 Disaster alert", lost: "💔 Too late", rescue: "✅ Rescue done", dispatch: "🚒 Team dispatched", undo: "⏪ Order undone" };
attach({
  name: "Screen",
  update(event) {
    drawLog();
    if (!ALERT_TITLES[event.kind]) return;
    const card = document.createElement("div");
    card.className = `alert ${event.kind}`;
    card.innerHTML = `<b>${ALERT_TITLES[event.kind]}</b>${event.text}`;
    if (event.kind === "disaster") {
      const chips = document.createElement("div");
      chips.className = "chips";
      event.notified.forEach((name, i) => {
        const chip = document.createElement("span");
        chip.textContent = `${name} notified`;
        chip.title = event.reactions[i];
        chip.style.animationDelay = `${0.4 + i * 0.35}s`;
        chips.append(chip);
      });
      card.append(chips);
    }
    $("alerts").prepend(card);
    setTimeout(() => card.remove(), 5000);
    while ($("alerts").children.length > 4) $("alerts").lastChild.remove();
  },
});

function drawLog() {
  if ($("garage").hidden) return;
  $("log").replaceChildren(...state.log.slice(-10).reverse().map((event) =>
    Object.assign(document.createElement("li"), { className: event.kind, innerHTML: `<small>${event.at}s</small>${event.text}` })));
}

function onBuildingClick(district) {
  const incident = sendTeam(district);
  render();
  drawGarage();
  const upgrades = {};
  incident.crew.forEach((unit) => (upgrades[unit.type === "FireTruck" ? "fire" : unit.type.toLowerCase()] = unit.upgrades));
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

$("undo").addEventListener("click", () => {
  const incident = undoLast();
  if (!incident) return;
  city.undo(incident.district);
  const flash = $("rewind");
  flash.classList.remove("play");
  void flash.offsetWidth; // lets the animation start again
  flash.classList.add("play");
  render();
  drawGarage();
});

$("start").addEventListener("click", () => {
  city.reset();
  startGame();
  drawGarage();
  $("screen").hidden = true;
  render();
});

function frame(now) {
  // A hidden tab pauses the game instead of eating the clock.
  const delta = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
  last = now;
  if (state.phase === "playing") {
    for (const district of tick(delta)) {
      city.collapse(district);
      city.popup(district, "Too late 💔", true);
    }
    render();
    if (state.phase === "over") {
      city.reset();
      showEnd();
    }
  }
  requestAnimationFrame(frame);
}

render();
requestAnimationFrame(frame);
