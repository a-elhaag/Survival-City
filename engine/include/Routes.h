#pragma once

#include "Command.h"
#include "DisasterSensor.h"
#include "EmergencyCenter.h"
#include "EvacuationStrategy.h"
#include "EventStreamObserver.h"
#include "UnitDecorator.h"
#include "UnitFactory.h"

#include <atomic>
#include <chrono>
#include <cstdint>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <random>
#include <string>
#include <vector>

using namespace std;

namespace httplib {
class Server;
}

// One line of the event log: every disaster, dispatch, undo, plan change and rescue.
struct LogEntry {
    uint64_t id;
    string kind;
    string text;
    long long seconds; // since the server started
    string district; // empty when the line is not about one district
};

class ActionLog {
    mutable mutex mutex_;
    vector<LogEntry> entries_;
    chrono::steady_clock::time_point started_ = chrono::steady_clock::now();

public:
    void add(const string& kind, const string& text, const string& district = "");
    vector<LogEntry> all() const;
    // Entries newer than id that are not disasters (disasters travel through the Observer stream).
    vector<LogEntry> actionsAfter(uint64_t id) const;
};

// Everything the routes share. It wires the six patterns together:
//   Singleton: EmergencyCenter    Factory + Decorator: addUnit()    Command: orders
//   Strategy: plan                Observer: sensor with its listeners
class Server {
public:
    Server();

    EmergencyCenter& center;
    DisasterSensor sensor;
    vector<shared_ptr<DepartmentObserver>> departments;
    shared_ptr<EventStreamObserver> stream;
    EvacuationContext plan;
    OrderManager orders;
    ActionLog log;

    // One record of an order: which unit went to which incident.
    struct Order {
        string unitId;
        string incidentId;
    };
    mutex stateMutex; // guards assignments and groups
    map<string, shared_ptr<DispatchAssignment>> assignments;
    vector<vector<Order>> groups; // one group per dispatch; Undo reverses the newest group

    // Factory + Decorator: builds the unit and wraps it in the chosen equipment.
    // Throws invalid_argument for an unknown type or upgrade.
    string addUnit(const string& type, const vector<string>& upgrades, bool announce = true);
    // A new game: closes every incident, empties and refills the garage (9 units, 3 of each type) and resets the plan.
    void newGame();

    // Picks a free district, tells the sensor, and returns what happened (nothing if the city is full).
    optional<Disaster> simulate();

    // Thread-safe random number between lo and hi (both included).
    int roll(int lo, int hi);
    int nextIncidentNumber() { return ++incidentCounter_; }

private:
    mt19937 random_{random_device{}()};
    atomic<int> incidentCounter_{0};
    mutex randomMutex_;
    mutex simulateMutex_; // one disaster is created at a time
};

// allowedOrigin: one extra website (for example https://name.github.io) that may use the server.
// Empty keeps the server local-only.
void registerRoutes(httplib::Server& http, Server& app, const string& allowedOrigin = "");
