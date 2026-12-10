import { state, simulateDisaster } from "./api.js";
import { createCity } from "./city.js";

const city = createCity(document.getElementById("view"));

function render() {
  document.getElementById("saved").textContent = state.saved;
  document.getElementById("incidents").textContent = state.incidents.length;
  document.getElementById("units").textContent = state.units;
  city.setIncidents(state.incidents);
}

document.getElementById("simulate").addEventListener("click", () => {
  simulateDisaster();
  render();
});

render();
