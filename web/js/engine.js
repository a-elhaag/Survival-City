// The engine the game talks to. It has the same routes as the C++ server (section 6 of the report),
// but answers from the fake game in api.js. Open the page with ?engine=http://localhost:8080
// and the same calls go to the real server instead.
import * as game from "./api.js";

// Which engine? ?engine=http://host:port uses that server. Otherwise the page asks the address it came from:
// if the C++ server answers /api/state there, the game plays on the real server. If not, the fake game runs.
const PARAM = new URLSearchParams(location.search).get("engine") || window.SURVIVAL_ENGINE || null;
let REAL = PARAM; // a base URL, "" for the same address, or null for the fake engine
export const ready = (async () => {
  if (REAL === null) {
    try {
      const response = await fetch("/api/state");
      if (response.ok && (response.headers.get("content-type") || "").includes("json")) REAL = "";
    } catch { /* no server here: play on the fake engine */ }
  }
  if (REAL !== null) startLive();
})();
export const isLive = () => REAL !== null;

const fail = (status, message) => Object.assign(new Error(message), { status });
const unitView = (unit) => ({ id: unit.id, type: unit.type, upgrades: [...unit.upgrades], description: game.describe(unit), busy: Boolean(unit.busy) });
const incidentView = ({ id, district, type, people, severe, needs, left, total, assigned }) => ({ id, district, type, people, severe, needs, left, total, assigned });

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
    if (!unit) throw fail(400, "Unknown unit type");
    return unitView(unit);
  },
  // Command: the order is remembered so /api/undo can reverse it.
  "POST /api/dispatch": ({ district, team }) => {
    if (!game.canSend(district, team)) throw fail(409, "That team cannot be sent there");
    const incident = game.sendTeam(district, team);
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

// ---- Real server ----
// Every call to the server waits for the one before it, so a slow answer can never overwrite a newer one.
let chain = Promise.resolve();
function call(method, route, body = {}) {
  const run = async () => {
    const response = await fetch(REAL + route, { method, headers: { "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body) });
    if (!response.ok) throw fail(response.status, await response.text());
    return response.json();
  };
  const result = chain.then(run, run);
  chain = result.catch(() => {});
  return result;
}
const sync = async () => game.adoptServer(await call("GET", "/api/state"));

function startLive() {
  // The game tells the server about the day starting, a disaster to create, a rescue and a place that was lost.
  game.goLive({
    reset: () => call("POST", "/api/reset").then(game.adoptServer).catch(console.warn),
    spawn: () => call("POST", "/api/simulate").then(sync).catch(() => {}),
    resolve: (incidentId) => call("POST", "/api/resolve", { incidentId }).catch(console.warn),
    expire: (incidentId) => call("POST", "/api/expire", { incidentId }).catch(console.warn),
  });
  // The server also makes disasters on its own timer, and units change state: look at it twice a second.
  setInterval(() => game.state.phase === "playing" && sync().catch(() => {}), 500);
}

const liveRoutes = {
  "GET /api/state": () => call("GET", "/api/state"),
  "POST /api/units": async (body) => {
    const unit = await call("POST", "/api/units", body); // Factory + Decorator, built by the server
    await sync();
    return unit;
  },
  "POST /api/dispatch": async ({ district, team }) => {
    const sent = await call("POST", "/api/dispatch", { district, team }); // Command: the server stores the order
    game.applyDispatch(sent);
    return sent;
  },
  "POST /api/undo": async () => {
    const done = await call("POST", "/api/undo");
    game.applyUndo(done);
    return done;
  },
  "POST /api/plan": async (body) => {
    const done = await call("POST", "/api/plan", body); // Strategy: the server re-sorts
    game.applyPlan(done.plan);
    return done;
  },
  "POST /api/simulate": async () => {
    const done = await call("POST", "/api/simulate");
    await sync();
    return done;
  },
  "GET /api/log": () => call("GET", "/api/log"),
};

// Like fetch: answers later, with JSON, or rejects with an error that has a status.
export async function request(method, route, body = {}) {
  await ready;
  const handler = (REAL !== null ? liveRoutes : routes)[`${method} ${route}`];
  if (!handler) throw fail(404, `No route ${method} ${route}`);
  return handler(body);
}

// GET /api/events: live events. The fake engine is an Observer; the real one is a Server-Sent Events stream.
export function subscribe(onEvent) {
  let stop = () => {};
  ready.then(() => {
    if (REAL !== null) {
      const stream = new EventSource(REAL + "/api/events");
      stream.onmessage = (message) => {
        const event = JSON.parse(message.data);
        game.pushLog(event);
        onEvent(event);
      };
      stop = () => stream.close();
    } else {
      const observer = { name: "Screen", update: onEvent };
      game.attach(observer);
      stop = () => game.detach(observer);
    }
  });
  return () => stop();
}
