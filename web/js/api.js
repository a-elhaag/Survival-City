// Game rules and fake data. Swap the incident and unit parts for the C++ engine later.
const DISTRICTS = ["D1", "D2", "D3", "D4", "D5", "D6"];
const GAME_TIME = 120;
const MAX_INCIDENTS = 6; // the city gets busier as the day goes on
const incidentLimit = () => 4 + Math.floor(pressure() * 2.5); // 4 early, up to 6 at night
const STAR_SCORES = [400, 700, 1000];
let nextId = 0;
let nextUnit = 0;

// Factory: one garage per unit type builds the unit. Decorator: upgrades wrap it and stack.
export const UNIT_TYPES = { Ambulance: "Ambulance", FireTruck: "Fire Truck", Police: "Police" };
export const UPGRADES = ["Oxygen", "Heavy Tools", "Medical Kit"];

// What a call asks for: a unit type, optionally "+" one piece of equipment.
// The C++ server keeps the same table in engine/include/Needs.h.
export function needsFor(type, severe) {
  const truck = type === "Earthquake" ? "FireTruck+Heavy Tools" : "FireTruck+Oxygen";
  const needs = ["Police", severe ? "Ambulance+Medical Kit" : "Ambulance", truck];
  // A severe call takes one more vehicle: more police for a flood, a second truck otherwise.
  if (severe) needs.push(type === "Flood" ? "Police" : truck);
  return needs;
}
export const teamMatches = (team, needs) => [...team].sort().join() === [...needs].sort().join();
// Seconds a new call waits: time to choose a team, and more for a severe one.
const timeFor = (severe) => 48 - 14 * pressure() + (severe ? 20 : 0);

export function buildUnit(type, upgrades = []) {
  if (!UNIT_TYPES[type]) return null;
  // Decorator: each chosen upgrade wraps the unit, in the order picked.
  const unit = { id: ++nextUnit, type, upgrades: UPGRADES.filter((name) => upgrades.includes(name)) };
  state.garage.push(unit);
  notify("unit", `${describe(unit)} created`);
  return unit;
}
const startingUnits = () => {
  nextUnit = 0;
  return ["Ambulance", "FireTruck", "Police", "Ambulance", "FireTruck", "Police", "Ambulance", "FireTruck", "Police"].map((type) => ({ id: ++nextUnit, type, upgrades: [] }));
};
// Same text the C++ description() gives: "Fire Truck + Oxygen + Heavy Tools".
export const describe = (unit) => [UNIT_TYPES[unit.type], ...unit.upgrades].join(" + ");
export function upgradeUnit(id, name) {
  const unit = state.garage.find((item) => item.id === id);
  if (!unit || !UPGRADES.includes(name) || unit.upgrades.includes(name)) return null;
  unit.upgrades.push(name);
  notify("unit", `${describe(unit)}`);
  return unit;
}

// Observer: the sensor (this file) knows nothing about who listens. Each listener has update(event).
const observers = [];
export const attach = (observer) => observers.push(observer);
export const detach = (observer) => observers.splice(observers.indexOf(observer), 1);
function notify(kind, text, extra = {}) {
  if (live) return null; // live mode: the server writes the log and sends the events
  const event = { id: state.log.length + 1, kind, text, at: Math.round(state.time), notified: [], ...extra };
  state.log.push(event);
  for (const observer of [...observers]) observer.update(event);
  return event;
}

// The three departments that react to every disaster.
const department = (name, reaction) => ({
  name,
  update(event) {
    if (event.kind === "disaster") event.notified.push(name);
    if (event.kind === "disaster") event.reactions.push(`${name}: ${reaction(event)}`);
  },
});
attach(department("Hospital", (event) => `preparing beds for ${event.people} people`));
attach(department("Fire Station", (event) => (event.type === "Earthquake" ? "heavy rescue crews ready" : "trucks on standby")));
attach(department("Police", (event) => `securing ${event.district}`));

// ---- Live mode: the C++ server is the source of truth for units, incidents, the plan and the log ----
// engine.js turns this on when it finds a server. The game keeps only the day clock, hearts and score.
let live = null;
const gone = new Set(); // incidents already finished or lost here: ignore them if the server still lists them
const PLAN_KEYS = { NearestFirst: "nearest", MostCriticalFirst: "critical", LargestGroupFirst: "largest" };
export const goLive = (hooks) => (live = hooks);
export const isLive = () => Boolean(live);

// Copies the server's snapshot into the game state. Objects are kept by id, so the crews and incidents
// the screen is already holding stay valid.
export function adoptServer(server) {
  if (!live) return;
  const known = new Map(state.garage.map((unit) => [unit.id, unit]));
  state.garage = server.units.map((item) => {
    const unit = known.get(item.id) ?? { id: item.id };
    Object.assign(unit, { type: item.type, upgrades: item.upgrades });
    unit.busy = item.busy || Boolean(unit.away); // a unit is "away" until its vehicles are back in the garage
    return unit;
  });
  const have = new Map(state.incidents.map((incident) => [incident.id, incident]));
  state.incidents = server.incidents.filter((item) => !gone.has(item.id)).map((item) => {
    const incident = have.get(item.id) ?? { id: item.id, district: item.district, type: item.type, people: item.people, severe: item.severe, needs: item.needs, total: timeFor(item.severe), assigned: false };
    if (!have.has(item.id)) {
      incident.left = incident.total;
      state.calls.push(incident);
    }
    incident.assigned = item.assigned;
    return incident;
  });
  state.plan = PLAN_KEYS[server.plan] ?? state.plan;
}
// The server accepted the dispatch: mark the incident and its crew here too.
export function applyDispatch(sent) {
  const incident = state.incidents.find((item) => item.id === sent.incident.id);
  if (!incident) return null;
  incident.onPlan = rescueOrder()[0] === incident; // did the player follow the playbook?
  incident.assigned = true;
  incident.crew = sent.units.map((item) => state.garage.find((unit) => unit.id === item.id)).filter(Boolean);
  incident.crew.forEach((unit) => { unit.busy = true; unit.away = true; });
  state.orders.push(incident);
  return incident;
}
export function applyUndo(done) {
  const incident = state.incidents.find((item) => item.id === done.incident?.id);
  if (!incident) return;
  state.orders.splice(state.orders.indexOf(incident), 1);
  incident.assigned = false;
  incident.crew?.forEach((unit) => { unit.busy = false; unit.away = false; });
  incident.crew = null;
}
export function applyPlan(name) {
  state.plan = PLAN_KEYS[name] ?? state.plan;
}
// Events from the server's stream go into the log the Garage panel shows.
export function pushLog(event) {
  state.log.push({ ...event, at: Math.round(state.time) });
}

export const state = {};
let spawnIn = 0;

function reset(phase) {
  Object.assign(state, {
    phase, // "ready", "playing" or "over"
    time: GAME_TIME,
    hearts: 3,
    saved: 0,
    score: 0,
    combo: 0,
    garage: startingUnits(),
    incidents: [],
    plan: "critical",
    log: [],
    orders: [], // Command history: every dispatch, newest last
    calls: [], // every call of the day, to count who was not reached
  });
  spawnIn = 0.5;
}
reset("ready");

export const startGame = () => {
  reset("playing");
  gone.clear();
  live?.reset(); // the server starts a new day too
};
// How much of the day has passed, and what to call that part of it.
export const dayProgress = () => (state.phase === "ready" ? 0.05 : 1 - state.time / GAME_TIME);
// Seconds of the day that were played, whatever length the day is.
export const timeSurvived = () => GAME_TIME - state.time;
export const dayName = () =>
  [[0.25, "Morning"], [0.6, "Noon"], [0.85, "Evening"], [Infinity, "Night"]]
    .find(([until]) => dayProgress() < until)[1];
// Free units are the ones sitting in the garage (not out on a mission).
export const units = () => state.garage.filter((unit) => !unit.busy).length;
export const stars = () => STAR_SCORES.filter((score) => state.score >= score).length;

const WATERFRONT = ["D3", "D4"]; // the districts facing the Nile

// 0 at the start of the game, 1 at the end.
const pressure = () => 1 - state.time / GAME_TIME;

function spawn() {
  if (state.phase !== "playing") return null;
  const calm = DISTRICTS.filter((id) => !state.incidents.some((item) => item.district === id));
  if (!calm.length || state.incidents.length >= Math.min(MAX_INCIDENTS, incidentLimit())) return null;
  if (live) {
    live.spawn(); // the server's sensor picks the disaster; it shows up here on the next sync
    return null;
  }
  // Now and then a call is severe: never the only call, and never two at once.
  const severe = state.incidents.length > 0 && !state.incidents.some((item) => item.severe) && Math.random() < 0.3;
  const total = timeFor(severe);
  let type = ["Fire", "Earthquake", "Flood"][Math.floor(Math.random() * 3)];
  let district = calm[Math.floor(Math.random() * calm.length)];
  // Floods only happen where the Nile can reach the houses.
  if (type === "Flood" && !WATERFRONT.includes(district)) {
    const shore = calm.filter((id) => WATERFRONT.includes(id));
    if (shore.length) district = shore[Math.floor(Math.random() * shore.length)];
    else type = "Fire";
  }
  const incident = {
    id: ++nextId,
    district,
    type,
    total,
    left: total,
    people: severe ? 7 + Math.floor(Math.random() * 3) : 3 + Math.floor(Math.random() * 4),
    severe,
    needs: needsFor(type, severe),
    assigned: false,
  };
  state.incidents.push(incident);
  state.calls.push(incident);
  notify("disaster", `${severe ? "Severe " : ""}${type} in ${district}: ${incident.people} trapped`, { district, type, severe, people: incident.people, reactions: [] });
  return incident;
}
export const simulate = spawn;

// Moves the clock forward. Returns the districts that ran out of time.
export function tick(delta) {
  if (state.phase !== "playing") return [];
  state.time = Math.max(0, state.time - delta);
  spawnIn -= delta;
  if (spawnIn <= 0) {
    spawn();
    spawnIn = 8 - 4.5 * pressure();
  }

  for (const incident of state.incidents) {
    if (!incident.assigned) incident.left -= delta;
  }
  const lost = state.incidents.filter((incident) => incident.left <= 0);
  state.incidents = state.incidents.filter((incident) => incident.left > 0);
  for (const incident of lost) live?.expire(incident.id);
  for (const incident of lost) gone.add(incident.id);
  for (const incident of lost) notify("lost", `Too late in ${incident.district}`, { district: incident.district });
  if (lost.length) {
    state.hearts = Math.max(0, state.hearts - lost.length);
    state.combo = 0;
  }
  if (!state.time || !state.hearts) state.phase = "over";
  return lost.map((incident) => incident.district);
}

export const waitingAt = (district) =>
  state.phase === "playing" ? state.incidents.find((incident) => incident.district === district && !incident.assigned) : undefined;

// A free unit for every entry of the team, or null when there are not enough.
function pick(team) {
  const chosen = [];
  for (const entry of team) {
    const [type] = entry.split("+");
    const unit = state.garage.find((item) => item.type === type && !item.busy && !chosen.includes(item));
    if (!unit) return null;
    chosen.push(unit);
  }
  return chosen;
}
export const canSend = (district, team) => {
  const incident = waitingAt(district);
  return Boolean(incident && teamMatches(team, incident.needs) && pick(team));
};

export function sendTeam(district, team) {
  const incident = waitingAt(district);
  incident.onPlan = rescueOrder()[0] === incident; // did the player follow the playbook?
  incident.assigned = true; // the countdown stops once help is coming
  // Command: the order remembers which units it sent, so it can be undone later.
  incident.crew = pick(team);
  incident.crew.forEach((unit, i) => {
    unit.busy = true;
    unit.upgrades = team[i].split("+").slice(1); // Decorator: load the chosen gear
  });
  state.orders.push(incident);
  notify("dispatch", `Team sent to ${district}`, { district });
  return incident;
}

// Answering with more than half the time left keeps the combo going.
export function rescued(incident) {
  const quick = incident.left > incident.total / 2;
  state.combo = quick ? Math.min(state.combo + 1, 3) : 1;
  const bonus = equipmentBonus(incident);
  const points = incident.people * 10 * state.combo + bonus.reduce((sum, [, extra]) => sum + extra, 0);
  incident.bonus = bonus;
  state.score += points;
  state.saved += incident.people;
  state.incidents = state.incidents.filter((item) => item !== incident);
  gone.add(incident.id);
  live?.resolve(incident.id);
  notify("rescue", `${incident.district}: ${incident.people} saved, +${points}`, { district: incident.district });
  return points;
}

export function teamHome(crew) {
  crew.forEach((unit) => { unit.busy = false; unit.away = false; });
}

// Extra points for handling a severe call, and for following the playbook.
function equipmentBonus(incident) {
  const bonus = [];
  if (incident.severe) bonus.push(["Severe", 30]);
  if (incident.onPlan) bonus.push(["Playbook", 10]);
  return bonus;
}

// The newest order that is still on its way. Finished rescues cannot be taken back.
const lastOrder = () => [...state.orders].reverse().find((incident) => state.incidents.includes(incident));
export const canUndo = () => state.phase === "playing" && Boolean(lastOrder());

export function undoLast() {
  const incident = lastOrder();
  if (!incident) return null;
  state.orders.splice(state.orders.indexOf(incident), 1);
  incident.assigned = false; // its countdown starts again where it stopped
  teamHome(incident.crew);
  incident.crew = null;
  notify("undo", `Order to ${incident.district} undone`, { district: incident.district });
  return incident;
}

// Strategy: each plan is one way to sort the waiting incidents. Swapping the plan swaps the sort.
const FROM_HQ = { D1: 17, D2: 30, D3: 26, D4: 36, D5: 26, D6: 12 }; // distance from the HQ, in city units
export const PLANS = {
  nearest: { name: "Nearest First", note: "Closest to HQ", sort: (x, y) => FROM_HQ[x.district] - FROM_HQ[y.district] },
  critical: { name: "Most Critical First", note: "Least time left", sort: (x, y) => x.left - y.left },
  largest: { name: "Largest Group First", note: "Most people trapped", sort: (x, y) => y.people - x.people },
};
export const rescueOrder = () => state.incidents.filter((incident) => !incident.assigned).sort(PLANS[state.plan].sort);
export const setPlan = (key) => {
  if (!PLANS[key] || state.plan === key) return;
  state.plan = key;
  notify("plan", `Plan: ${PLANS[key].name}`);
};
