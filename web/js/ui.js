import { state, startGame, units, stars, tick, canHelp, sendTeam, rescued, teamHome } from "./api.js";
import { createCity } from "./city.js";

const $ = (id) => document.getElementById(id);
const city = createCity($("view"), { canHelp, onBuildingClick });
let last = null;

function set(id, text) {
  if ($(id).textContent !== String(text)) $(id).textContent = text;
}

function render() {
  const minutes = Math.floor(Math.ceil(state.time) / 60);
  const seconds = String(Math.ceil(state.time) % 60).padStart(2, "0");
  set("saved", state.saved);
  set("incidents", state.incidents.length);
  set("units", units());
  set("score", state.score);
  set("time", `${minutes}:${seconds}`);
  set("hearts", "❤️".repeat(state.hearts) + "🤍".repeat(3 - state.hearts));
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
  set("title", state.hearts ? "Time's up!" : "The city needed you");
  set("stars", "⭐".repeat(count) + "☆".repeat(3 - count));
  set("text", `${state.score} points · ${state.saved} people saved`);
  set("start", "Play again");
  $("stars").hidden = false;
  $("screen").hidden = false;
}

function onBuildingClick(district) {
  const incident = sendTeam(district);
  render();
  city.rescue(district, {
    onRescued() {
      city.popup(district, `+${rescued(incident)}`);
      render();
    },
    onHome() {
      teamHome();
      render();
    },
  });
  render();
}

$("start").addEventListener("click", () => {
  city.reset();
  startGame();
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
