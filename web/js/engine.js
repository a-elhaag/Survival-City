// The engine the game talks to. It has the same routes as the C++ server (section 6 of the report),
// but answers from the fake game in api.js. Open the page with ?engine=http://localhost:8080
// and the same calls go to the real server instead.
import * as game from "./api.js";

const REAL = new URLSearchParams(location.search).get("engine");

const fail = (status, message) => Object.assign(new Error(message), { status });
const unitView = (unit) => ({ id: unit.id, type: unit.type, upgrades: [...unit.upgrades], description: game.describe(unit), busy: Boolean(unit.busy) });
const incidentView = ({ id, district, type, people, left, total, assigned }) => ({ id, district, type, people, left, total, assigned });

const routes = {
  "GET /api/state": () => ({
    phase: game.state.phase,
    plan: game.state.plan,
    units: game.state.garage.map(unitView),
    incidents: game.state.incidents.map(incidentView),
    stats: { saved: game.state.saved, score: game.state.score, hearts: game.state.hearts, combo: game.state.combo, free: game.units(), stars: game.stars() },
  }),
  // Factory + Decorator: build the unit, then wrap it in the chosen equipment.
  "POST /api/units": ({ type, upgrades = [] }) => {
    const unit = game.buildUnit(type, upgrades);
    if (!unit) throw fail(400, "Unknown unit type or the garage is full");
    return unitView(unit);
  },
  // Command: the order is remembered so /api/undo can reverse it.
  "POST /api/dispatch": ({ district }) => {
    if (!game.canHelp(district)) throw fail(409, "Nothing to dispatch: no incident there or no free team");
    const incident = game.sendTeam(district);
    return { incident: incidentView(incident), units: incident.crew.map(unitView) };
  },
  "POST /api/undo": () => {
    const incident = game.undoLast();
    if (!incident) throw fail(409, "No order to undo");
    return { incident: incidentView(incident) };
  },
  // Strategy: swap the evacuation plan.
  "POST /api/plan": ({ plan }) => {
    if (!game.PLANS[plan]) throw fail(400, "Unknown plan");
    game.setPlan(plan);
    return { plan: game.state.plan, order: game.rescueOrder().map((incident) => incident.district) };
  },
  "POST /api/simulate": () => {
    const incident = game.simulate();
    if (!incident) throw fail(409, "No disaster could start now");
    return incidentView(incident);
  },
  "GET /api/log": () => game.state.log,
};

// Like fetch: answers later, with JSON, or rejects with an error that has a status.
export async function request(method, route, body = {}) {
  if (REAL) {
    const response = await fetch(REAL + route, { method, headers: { "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body) });
    if (!response.ok) throw fail(response.status, await response.text());
    return response.json();
  }
  const handler = routes[`${method} ${route}`];
  if (!handler) throw fail(404, `No route ${method} ${route}`);
  return handler(body);
}

// GET /api/events: live events. The fake engine is an Observer; the real one is a Server-Sent Events stream.
export function subscribe(onEvent) {
  if (REAL) {
    const stream = new EventSource(REAL + "/api/events");
    stream.onmessage = (message) => onEvent(JSON.parse(message.data));
    return () => stream.close();
  }
  const observer = { name: "Screen", update: onEvent };
  game.attach(observer);
  return () => game.detach(observer);
}
