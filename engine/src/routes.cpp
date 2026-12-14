// The HTTP routes of section 6. Each route only calls the pattern classes; no game rules live here.
#include "../third_party/httplib.h"

#include "Routes.h"

#include "Needs.h"

#include <algorithm>
#include <set>
#include <sstream>
#include <thread>

using namespace std;

namespace {

// ---- tiny JSON helpers: the bodies are small and flat, so a full library is not needed ----

string quote(const string& text) {
    string out = "\"";
    for (char c : text) {
        switch (c) {
        case '"': out += "\\\""; break;
        case '\\': out += "\\\\"; break;
        case '\n': out += "\\n"; break;
        default:
            if (static_cast<unsigned char>(c) >= 0x20) out += c;
        }
    }
    return out + "\"";
}

string quoteAll(const vector<string>& items) {
    string out = "[";
    for (size_t i = 0; i < items.size(); ++i) out += (i ? "," : "") + quote(items[i]);
    return out + "]";
}

// Reads the quoted string that starts at position `at` (which points at the opening quote).
string readQuoted(const string& text, size_t& at) {
    string out;
    for (++at; at < text.size() && text[at] != '"'; ++at) {
        if (text[at] == '\\' && at + 1 < text.size()) ++at;
        out += text[at];
    }
    ++at;
    return out;
}

size_t afterKey(const string& body, const string& key) {
    size_t at = body.find("\"" + key + "\"");
    if (at == string::npos) return string::npos;
    at = body.find(':', at);
    if (at == string::npos) return at;
    while (++at < body.size() && isspace(static_cast<unsigned char>(body[at]))) {}
    return at;
}

string jsonString(const string& body, const string& key) {
    size_t at = afterKey(body, key);
    if (at == string::npos || at >= body.size() || body[at] != '"') return "";
    return readQuoted(body, at);
}

vector<string> jsonStrings(const string& body, const string& key) {
    vector<string> items;
    size_t at = afterKey(body, key);
    if (at == string::npos || at >= body.size() || body[at] != '[') return items;
    for (++at; at < body.size() && body[at] != ']'; ++at) {
        if (body[at] == '"') items.push_back(readQuoted(body, at)), --at;
    }
    return items;
}

// ---- views of the engine's data ----

string typeName(DisasterType type) { return toString(type); }

// "Fire Truck + Oxygen + Medical Kit" -> ["Oxygen", "Medical Kit"]
vector<string> upgradesOf(const string& description) {
    vector<string> upgrades;
    const string glue = " + ";
    size_t at = description.find(glue);
    while (at != string::npos) {
        size_t start = at + glue.size();
        size_t next = description.find(glue, start);
        upgrades.push_back(description.substr(start, next == string::npos ? next : next - start));
        at = next;
    }
    return upgrades;
}

string unitJson(const UnitInfo& unit) {
    ostringstream out;
    out << "{\"id\":" << quote(unit.id) << ",\"type\":" << quote(unit.type)
        << ",\"description\":" << quote(unit.description) << ",\"upgrades\":" << quoteAll(upgradesOf(unit.description))
        << ",\"capabilities\":" << quoteAll(unit.capabilities)
        << ",\"busy\":" << (unit.incident ? "true" : "false")
        << ",\"incident\":" << (unit.incident ? quote(*unit.incident) : "null") << "}";
    return out.str();
}

string incidentJson(const Incident& incident) {
    ostringstream out;
    out << "{\"id\":" << quote(incident.id) << ",\"district\":" << quote(incident.district)
        << ",\"type\":" << quote(typeName(incident.type)) << ",\"severity\":" << incident.severity
        << ",\"people\":" << incident.peopleAtRisk << ",\"secondsLeft\":" << incident.secondsLeft
        << ",\"assigned\":" << (incident.assignedUnit ? "true" : "false")
        << ",\"unit\":" << (incident.assignedUnit ? quote(*incident.assignedUnit) : "null")
        << ",\"resolved\":" << (incident.resolved ? "true" : "false")
        << ",\"severe\":" << (isSevere(incident) ? "true" : "false") << ",\"needs\":" << quoteAll(needsFor(incident)) << "}";
    return out.str();
}

string errorJson(const string& message) { return "{\"error\":" + quote(message) + "}"; }

void send(httplib::Response& res, int status, const string& json) {
    res.status = status;
    res.set_content(json, "application/json");
}

vector<Incident> waiting(Server& app) {
    vector<Incident> list;
    for (auto& incident : app.center.activeIncidents()) {
        if (!incident.assignedUnit) list.push_back(incident);
    }
    return list;
}

string orderJson(Server& app) {
    vector<string> districts;
    for (const auto& incident : app.plan.prioritize(waiting(app))) districts.push_back(incident.district);
    return quoteAll(districts);
}

string stateJson(Server& app) {
    StateSnapshot snapshot = app.center.snapshot();
    ostringstream out;
    out << "{\"plan\":" << quote(app.plan.planName()) << ",\"order\":" << orderJson(app) << ",\"units\":[";
    for (size_t i = 0; i < snapshot.units.size(); ++i) out << (i ? "," : "") << unitJson(snapshot.units[i]);
    out << "],\"incidents\":[";
    bool first = true;
    for (const auto& incident : snapshot.incidents) {
        if (incident.resolved) continue;
        out << (first ? "" : ",") << incidentJson(incident);
        first = false;
    }
    out << "],\"stats\":{\"unitsAvailable\":" << snapshot.unitsAvailable << ",\"units\":" << snapshot.units.size() << "}}";
    return out.str();
}

optional<Incident> findIncident(Server& app, const string& id) {
    for (const auto& incident : app.center.activeIncidents()) {
        if (incident.id == id) return incident;
    }
    return nullopt;
}

optional<string> planFor(const string& name) {
    if (name == "NearestFirst" || name == "nearest") return "NearestFirst";
    if (name == "MostCriticalFirst" || name == "critical") return "MostCriticalFirst";
    if (name == "LargestGroupFirst" || name == "largest") return "LargestGroupFirst";
    return nullopt;
}

string disasterEventJson(Server& app, const Disaster& disaster) {
    int people = 0;
    bool severe = false;
    for (const auto& incident : app.center.activeIncidents()) {
        if (incident.district != disaster.district) continue;
        people = incident.peopleAtRisk;
        severe = isSevere(incident);
    }
    vector<string> notified, reactions;
    for (const auto& department : app.departments) {
        if (!app.sensor.isAttached(department)) continue; // a detached listener does not react
        notified.push_back(department->department());
        reactions.push_back(department->department() + ": " + department->reaction(disaster, people));
    }
    return "{\"kind\":\"disaster\",\"text\":" + quote(disaster.description) + ",\"district\":" + quote(disaster.district) +
           ",\"type\":" + quote(typeName(disaster.type)) + ",\"people\":" + to_string(people) +
           ",\"severe\":" + (severe ? "true" : "false") +
           ",\"notified\":" + quoteAll(notified) + ",\"reactions\":" + quoteAll(reactions) + "}";
}

string entryJson(const LogEntry& entry) {
    return "{\"id\":" + to_string(entry.id) + ",\"kind\":" + quote(entry.kind) + ",\"text\":" + quote(entry.text) +
           ",\"at\":" + to_string(entry.seconds) +
           (entry.district.empty() ? "" : ",\"district\":" + quote(entry.district)) + "}";
}

// "localhost" or "127.0.0.1", alone or followed by ":port". Nothing else.
bool localHost(const string& host) {
    for (const string name : {"localhost", "127.0.0.1"}) {
        if (host == name) return true;
        if (host.size() > name.size() + 1 && host.compare(0, name.size() + 1, name + ":") == 0 &&
            host.find_first_not_of("0123456789", name.size() + 1) == string::npos) {
            return true;
        }
    }
    return false;
}

bool localOrigin(const string& origin) {
    const string scheme = "http://";
    return origin.rfind(scheme, 0) == 0 && localHost(origin.substr(scheme.size()));
}

constexpr size_t kWorkers = 64;       // threads that answer requests
constexpr int kMaxStreams = 32;            // each open event stream keeps one worker busy
constexpr size_t kMaxBody = 16 * 1024;
constexpr size_t kMaxUnits = 15;      // the same cap the game page uses

} // namespace

// ---- ActionLog ----

void ActionLog::add(const string& kind, const string& text, const string& district) {
    lock_guard<mutex> guard(mutex_);
    long long seconds = chrono::duration_cast<chrono::seconds>(chrono::steady_clock::now() - started_).count();
    entries_.push_back(LogEntry{entries_.size() + 1, kind, text, seconds, district});
}

vector<LogEntry> ActionLog::all() const {
    lock_guard<mutex> guard(mutex_);
    return entries_;
}

vector<LogEntry> ActionLog::actionsAfter(uint64_t id) const {
    lock_guard<mutex> guard(mutex_);
    vector<LogEntry> result;
    for (const auto& entry : entries_) {
        if (entry.id > id && entry.kind != "disaster") result.push_back(entry);
    }
    return result;
}

// ---- Server: wiring of the patterns ----

namespace {

// Observer: turns every detected disaster into an incident at HQ (one at a time per district).
class IncidentObserver final : public DisasterObserver {
    Server& app_;

public:
    explicit IncidentObserver(Server& app) : app_(app) {}
    void update(const Disaster& disaster) override {
        const auto others = app_.center.activeIncidents();
        bool severeAlready = false;
        for (const auto& active : others) {
            if (active.district == disaster.district) return;
            severeAlready = severeAlready || isSevere(active);
        }
        // Now and then a call is severe: never the only call, and never two at once.
        const bool severe = !others.empty() && !severeAlready && app_.roll(1, 10) <= 3;
        Incident incident;
        incident.id = "I" + to_string(app_.nextIncidentNumber());
        incident.district = disaster.district;
        incident.type = disaster.type;
        incident.severity = severe ? 3 : app_.roll(1, 2);
        incident.peopleAtRisk = severe ? app_.roll(7, 9) : app_.roll(3, 6);
        // The game's waiting time at the start of a day (timeFor in web/js/api.js).
        // ponytail: the game shortens it later in the day and can pause; the server does neither.
        incident.secondsLeft = severe ? 98 : 78;
        app_.center.addIncident(incident);
    }
};

// Observer: writes every disaster into the event log.
class LogObserver final : public DisasterObserver {
    ActionLog& log_;

public:
    explicit LogObserver(ActionLog& log) : log_(log) {}
    void update(const Disaster& disaster) override { log_.add("disaster", disaster.description); }
};

} // namespace

namespace {

// Factory builds the bare unit; each upgrade then wraps it, in the order given.
unique_ptr<Unit> buildUnit(const string& type, const vector<string>& upgrades) {
    set<string> seen;
    for (const auto& name : upgrades) {
        if (name != "Oxygen" && name != "Heavy Tools" && name != "Medical Kit") {
            throw invalid_argument("Unknown equipment: " + name);
        }
        if (!seen.insert(name).second) throw invalid_argument("Equipment listed twice: " + name);
    }
    RescueGarage::EquipUnit equip = [&](unique_ptr<Unit> unit) {
        for (const auto& name : upgrades) {
            if (name == "Oxygen") unit = make_unique<OxygenUpgrade>(move(unit));
            else if (name == "Heavy Tools") unit = make_unique<HeavyToolsUpgrade>(move(unit));
            else unit = make_unique<MedicalKitUpgrade>(move(unit));
        }
        return unit;
    };
    return UnitFactory::garageFor(type).prepareUnit(equip);
}

} // namespace

int Server::roll(int lo, int hi) {
    lock_guard<mutex> guard(randomMutex_);
    return uniform_int_distribution<int>(lo, hi)(random_);
}

Server::Server()
    : center(EmergencyCenter::getInstance()),
      departments{make_shared<Hospital>(), make_shared<FireStation>(), make_shared<PoliceStation>()},
      stream(make_shared<EventStreamObserver>()) {
    // "A new listener is one new class and one attach() call."
    for (const auto& department : departments) sensor.attach(department);
    sensor.attach(make_shared<IncidentObserver>(*this));
    sensor.attach(make_shared<LogObserver>(log));
    sensor.attach(stream);
}

string Server::addUnit(const string& type, const vector<string>& upgrades, bool announce) {
    auto unit = buildUnit(type, upgrades);
    string description = unit->description();
    string id = center.addUnit(move(unit));
    if (announce) log.add("unit", description + " created");
    return id;
}


void Server::newGame() {
    lock_guard<mutex> guard(stateMutex);
    lock_guard<mutex> noNewDisasters(simulateMutex_);
    for (const auto& incident : center.activeIncidents()) center.resolveIncident(incident.id);
    for (const auto& unit : center.snapshot().units) center.removeUnit(unit.id);
    assignments.clear();
    groups.clear();
    plan.setPlan(make_unique<MostCriticalFirst>());
    for (int i = 0; i < 3; ++i) {
        for (const char* type : {"Ambulance", "FireTruck", "Police"}) addUnit(type, {}, false);
    }
    log.add("game", "New game: 9 units ready");
}

optional<Disaster> Server::simulate() {
    // Picking a district and reporting it must be one step: the timer and requests run in parallel.
    lock_guard<mutex> guard(simulateMutex_);
    vector<string> free;
    for (const char* district : {"D1", "D2", "D3", "D4", "D5", "D6"}) {
        bool taken = false;
        for (const auto& incident : center.activeIncidents()) taken = taken || incident.district == district;
        if (!taken) free.push_back(district);
    }
    if (free.empty()) return nullopt;

    Disaster disaster{DisasterType::Earthquake, free[roll(0, static_cast<int>(free.size()) - 1)], ""};
    disaster.type = static_cast<DisasterType>(roll(0, 2));
    // Floods only reach the districts that face the river.
    if (disaster.type == DisasterType::Flood && disaster.district != "D3" && disaster.district != "D4") {
        vector<string> shore;
        for (const auto& district : free) {
            if (district == "D3" || district == "D4") shore.push_back(district);
        }
        if (shore.empty()) disaster.type = DisasterType::Fire;
        else disaster.district = shore[roll(0, static_cast<int>(shore.size()) - 1)];
    }
    disaster.description = toString(disaster.type) + " in " + disaster.district;
    sensor.detectDisaster(disaster);
    return disaster;
}

// ---- the routes ----

void registerRoutes(httplib::Server& http, Server& app, const string& allowedOrigin) {
    http.new_task_queue = [] { return new httplib::ThreadPool(kWorkers); };
    http.set_payload_max_length(kMaxBody);

    // Refuses other websites: they must not change the game, even if they cannot read the answer.
    // Local only: the Host check stops a foreign name that was pointed at 127.0.0.1.
    // With allowedOrigin set (a public deploy) the Host is the hosting name, so only the Origin is checked.
    const bool isPublic = !allowedOrigin.empty();
    // Public: only the allowed site counts (not localhost), and a change must come from a browser page (it has an Origin).
    // This blocks other websites and casual scripts. It is not a login: a script can fake the header.
    const auto trusted = [isPublic, allowedOrigin](const string& origin) { return isPublic ? origin == allowedOrigin : localOrigin(origin); };
    http.set_pre_routing_handler([isPublic, trusted](const httplib::Request& req, httplib::Response& res) {
        const bool foreignOrigin = (req.has_header("Origin") && !trusted(req.get_header_value("Origin"))) ||
                                   (isPublic && req.method == "POST" && !req.has_header("Origin"));
        if (!foreignOrigin && (isPublic || localHost(req.get_header_value("Host")))) return httplib::Server::HandlerResponse::Unhandled;
        send(res, 403, errorJson("Only the game page may use this server"));
        return httplib::Server::HandlerResponse::Handled;
    });

    // The page may come from another local port (for example the static server on :8123), or the allowed site.
    http.set_post_routing_handler([trusted](const httplib::Request& req, httplib::Response& res) {
        string origin = req.get_header_value("Origin");
        if (trusted(origin)) {
            res.set_header("Access-Control-Allow-Origin", origin);
            res.set_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
            res.set_header("Access-Control-Allow-Headers", "Content-Type");
        }
    });
    http.Options(R"(.*)", [](const httplib::Request&, httplib::Response& res) { res.status = 204; });

    // GET /api/state  (Singleton: one HQ owns everything)
    http.Get("/api/state", [&](const httplib::Request&, httplib::Response& res) { send(res, 200, stateJson(app)); });

    // POST /api/units  (Factory + Decorator + Singleton)
    http.Post("/api/units", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> guard(app.stateMutex); // a restart cannot empty the garage in between
        if (app.center.snapshot().units.size() >= kMaxUnits) return send(res, 409, errorJson("The garage is full"));
        try {
            string id = app.addUnit(jsonString(req.body, "type"), jsonStrings(req.body, "upgrades"));
            for (const auto& unit : app.center.snapshot().units) {
                if (unit.id == id) return send(res, 201, unitJson(unit));
            }
        } catch (const invalid_argument& error) {
            return send(res, 400, errorJson(error.what()));
        }
        send(res, 500, errorJson("Unit was lost"));
    });

    // POST /api/dispatch  (Command). Body: {"district":"D3","team":["Police","Ambulance","FireTruck+Oxygen"]}.
    // The team must be exactly what the call asks for (see Needs.h).
    http.Post("/api/dispatch", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> guard(app.stateMutex);
        string incidentId = jsonString(req.body, "incidentId");
        const string district = jsonString(req.body, "district");
        const vector<string> team = jsonStrings(req.body, "team");

        optional<Incident> incident;
        for (const auto& active : app.center.activeIncidents()) {
            if ((!incidentId.empty() && active.id == incidentId) || (incidentId.empty() && active.district == district)) incident = active;
        }
        if (!incident) return send(res, 404, errorJson("No active incident there"));
        if (incident->assignedUnit) return send(res, 409, errorJson("Help is already on the way"));
        if (!teamMatches(team, needsFor(*incident))) return send(res, 400, errorJson("That is not the team this call needs"));

        // Pick a free unit for every entry before touching any of them.
        StateSnapshot snapshot = app.center.snapshot();
        vector<string> chosen;
        vector<unique_ptr<Unit>> refits;
        for (const auto& entry : team) {
            const size_t plus = entry.find('+');
            const string type = entry.substr(0, plus);
            vector<string> equipment;
            if (plus != string::npos) equipment.push_back(entry.substr(plus + 1));
            for (const auto& unit : snapshot.units) {
                if (unit.type != type || unit.incident) continue;
                if (find(chosen.begin(), chosen.end(), unit.id) != chosen.end()) continue;
                chosen.push_back(unit.id);
                refits.push_back(buildUnit(type, equipment)); // Factory + Decorator: load the gear
                break;
            }
        }
        if (chosen.size() < team.size()) return send(res, 409, errorJson("Not enough free units yet"));
        for (size_t i = 0; i < chosen.size(); ++i) app.center.refitUnit(chosen[i], move(refits[i]));

        vector<Server::Order> group;
        for (const auto& id : chosen) {
            auto& assignment = app.assignments[id];
            if (!assignment) assignment = make_shared<DispatchAssignment>();
            if (!app.orders.issue(make_unique<DispatchCommand>(assignment, incident->id, app.center, id))) continue;
            group.push_back({id, incident->id});
        }
        if (group.empty()) return send(res, 409, errorJson("The order could not be issued"));
        app.groups.push_back(group);
        app.log.add("dispatch", "Team sent to " + incident->district, incident->district);

        ostringstream out;
        out << "{\"incident\":" << incidentJson(*findIncident(app, incident->id)) << ",\"units\":[";
        snapshot = app.center.snapshot();
        bool first = true;
        for (const auto& order : group) {
            for (const auto& unit : snapshot.units) {
                if (unit.id != order.unitId) continue;
                out << (first ? "" : ",") << unitJson(unit);
                first = false;
            }
        }
        out << "]}";
        send(res, 200, out.str());
    });

    // POST /api/undo  (Command: undo). Reverses the newest dispatch that can still be reversed.
    http.Post("/api/undo", [&](const httplib::Request&, httplib::Response& res) {
        lock_guard<mutex> guard(app.stateMutex);
        while (!app.groups.empty()) {
            auto group = app.groups.back();
            app.groups.pop_back();
            bool reversed = false;
            for (auto it = group.rbegin(); it != group.rend(); ++it) {
                if (app.orders.undoLast()) reversed = true;
            }
            if (!reversed) continue; // that rescue is already over; try the one before
            string incidentId = group.front().incidentId;
            auto incident = findIncident(app, incidentId);
            app.log.add("undo", "Order to " + (incident ? incident->district : incidentId) + " undone", incident ? incident->district : "");
            return send(res, 200, "{\"incident\":" + (incident ? incidentJson(*incident) : "null") + "}");
        }
        send(res, 409, errorJson("No order to undo"));
    });

    // POST /api/plan  (Strategy). Body: {"plan":"MostCriticalFirst"} (or "nearest", "critical", "largest").
    http.Post("/api/plan", [&](const httplib::Request& req, httplib::Response& res) {
        auto name = planFor(jsonString(req.body, "plan"));
        if (!name) return send(res, 400, errorJson("Unknown plan"));
        if (*name == "NearestFirst") app.plan.setPlan(make_unique<NearestFirst>());
        else if (*name == "MostCriticalFirst") app.plan.setPlan(make_unique<MostCriticalFirst>());
        else app.plan.setPlan(make_unique<LargestGroupFirst>());
        app.log.add("plan", "Plan: " + *name);
        send(res, 200, "{\"plan\":" + quote(*name) + ",\"order\":" + orderJson(app) + "}");
    });

    // POST /api/simulate  (Observer): the sensor detects a random disaster and tells every listener.
    http.Post("/api/simulate", [&](const httplib::Request&, httplib::Response& res) {
        auto disaster = app.simulate();
        if (!disaster) return send(res, 409, errorJson("Every district already has a disaster"));
        send(res, 200, "{\"district\":" + quote(disaster->district) + ",\"type\":" + quote(typeName(disaster->type)) +
                           ",\"text\":" + quote(disaster->description) + "}");
    });

    // POST /api/resolve (extra): the game reports that people were saved; the units come home.
    http.Post("/api/resolve", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> guard(app.stateMutex);
        string id = jsonString(req.body, "incidentId");
        auto incident = findIncident(app, id);
        if (!incident) return send(res, 404, errorJson("No active incident with that id"));
        // Every unit of the crew goes home, not only the first one the HQ remembers.
        for (const auto& unit : app.center.snapshot().units) {
            if (unit.incident != id) continue;
            if (app.assignments.count(unit.id)) app.assignments[unit.id]->finish(id);
            app.center.releaseUnit(unit.id);
        }
        app.center.resolveIncident(id);
        app.log.add("rescue", incident->district + ": " + to_string(incident->peopleAtRisk) + " saved", incident->district);
        send(res, 200, "{\"resolved\":" + quote(id) + "}");
    });

    // POST /api/reset (extra): the game starts a new day. Everything goes back to the start.
    http.Post("/api/reset", [&](const httplib::Request&, httplib::Response& res) {
        app.newGame();
        send(res, 200, stateJson(app));
    });

    // POST /api/expire (extra): nobody came in time. The incident is lost and its units are freed.
    http.Post("/api/expire", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> guard(app.stateMutex);
        string id = jsonString(req.body, "incidentId");
        auto incident = findIncident(app, id);
        if (!incident) return send(res, 404, errorJson("No active incident with that id"));
        // Every unit of the crew goes home, not only the first one the HQ remembers.
        for (const auto& unit : app.center.snapshot().units) {
            if (unit.incident != id) continue;
            if (app.assignments.count(unit.id)) app.assignments[unit.id]->finish(id);
            app.center.releaseUnit(unit.id);
        }
        app.center.resolveIncident(id);
        app.log.add("lost", "Too late in " + incident->district, incident->district);
        send(res, 200, "{\"expired\":" + quote(id) + "}");
    });

    // GET /api/log
    http.Get("/api/log", [&](const httplib::Request&, httplib::Response& res) {
        string out = "[";
        bool first = true;
        for (const auto& entry : app.log.all()) {
            out += (first ? "" : ",") + entryJson(entry);
            first = false;
        }
        send(res, 200, out + "]");
    });

    // GET /api/events  (Observer): live events as Server-Sent Events.
    auto streams = make_shared<atomic<int>>(0);
    http.Get("/api/events", [&app, streams](const httplib::Request&, httplib::Response& res) {
        if (++*streams > kMaxStreams) {
            --*streams;
            return send(res, 503, errorJson("Too many open game windows"));
        }
        struct Cursor {
            uint64_t disasters = 0;
            uint64_t actions = 0;
            int quiet = 0;
        };
        auto cursor = make_shared<Cursor>();
        // Start from "now": the client gets /api/log for the past.
        for (const auto& event : app.stream->eventsAfter(0)) cursor->disasters = event.sequence;
        for (const auto& entry : app.log.all()) cursor->actions = entry.id;

        res.set_header("Cache-Control", "no-cache");
        res.set_chunked_content_provider("text/event-stream", [&app, cursor](size_t, httplib::DataSink& sink) {
            string chunk;
            for (const auto& event : app.stream->waitForEventsAfter(cursor->disasters, chrono::milliseconds(250))) {
                cursor->disasters = event.sequence;
                chunk += "data: " + disasterEventJson(app, event.disaster) + "\n\n";
            }
            // One look at the log, so nothing added in between is skipped.
            for (const auto& entry : app.log.all()) {
                if (entry.id <= cursor->actions) continue;
                cursor->actions = entry.id;
                if (entry.kind != "disaster") chunk += "data: " + entryJson(entry) + "\n\n";
            }
            if (chunk.empty() && ++cursor->quiet >= 60) {
                chunk = ": keep-alive\n\n"; // about every 15 seconds
                cursor->quiet = 0;
            }
            return chunk.empty() || sink.write(chunk.data(), chunk.size());
        }, [streams](bool) { --*streams; });
    });
}
