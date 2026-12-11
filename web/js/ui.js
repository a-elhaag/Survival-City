import { state, UNIT_TYPES, UPGRADES, describe, startGame, dayProgress, dayName, units, stars, tick, canHelp, rescued, teamHome, canUndo, PLANS, setPlan, rescueOrder } from "./api.js";
import { createCity } from "./city.js";
import { request, subscribe } from "./engine.js";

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
  set("title", state.hearts ? "You kept the city safe all day!" : "The city needed you");
  set("stars", "⭐".repeat(count) + "☆".repeat(3 - count));
  set("text", `${state.score} points · ${state.saved} people saved`);
  set("start", "Play again");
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
subscribe((event) => {
  {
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

async function onBuildingClick(district) {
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
