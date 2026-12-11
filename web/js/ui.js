import { state, UNIT_TYPES, UPGRADES, buildUnit, upgradeUnit, describe, startGame, dayProgress, dayName, units, stars, tick, canHelp, sendTeam, rescued, teamHome, canUndo, undoLast } from "./api.js";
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
  city.setIncidents(state.incidents.map((incident) => {
    const danger = 1 - incident.left / incident.total; // 0 just started, 1 too late
    return {
      ...incident,
      danger,
      note: incident.assigned ? "Rescuing…" : "Help! 3 trapped",
      urgent: !incident.assigned && danger > 0.65,
    };
  }));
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
});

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
