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

namespace httplib {
class Server;
}

// One line of the event log: every disaster, dispatch, undo, plan change and rescue.
struct LogEntry {
    std::uint64_t id;
    std::string kind;
    std::string text;
    long long seconds; // since the server started
    std::string district; // empty when the line is not about one district
};

class ActionLog {
    mutable std::mutex mutex_;
    std::vector<LogEntry> entries_;
    std::chrono::steady_clock::time_point started_ = std::chrono::steady_clock::now();

public:
    void add(const std::string& kind, const std::string& text, const std::string& district = "");
    std::vector<LogEntry> all() const;
    // Entries newer than id that are not disasters (disasters travel through the Observer stream).
    std::vector<LogEntry> actionsAfter(std::uint64_t id) const;
};

// Everything the routes share. It wires the six patterns together:
//   Singleton: EmergencyCenter    Factory + Decorator: addUnit()    Command: orders
//   Strategy: plan                Observer: sensor with its listeners
class Server {
public:
    Server();

    EmergencyCenter& center;
    DisasterSensor sensor;
    std::vector<std::shared_ptr<DepartmentObserver>> departments;
    std::shared_ptr<EventStreamObserver> stream;
    EvacuationContext plan;
    OrderManager orders;
    ActionLog log;

    // One record of an order: which unit went to which incident.
    struct Order {
        std::string unitId;
        std::string incidentId;
    };
    std::mutex mutex; // guards assignments and groups
    std::map<std::string, std::shared_ptr<DispatchAssignment>> assignments;
    std::vector<std::vector<Order>> groups; // one group per dispatch; Undo reverses the newest group

    // Factory + Decorator: builds the unit and wraps it in the chosen equipment.
    // Throws std::invalid_argument for an unknown type or upgrade.
    std::string addUnit(const std::string& type, const std::vector<std::string>& upgrades, bool announce = true);
    // A new game: closes every incident, empties and refills the garage (9 units, 3 of each type) and resets the plan.
    void newGame();

    // Picks a free district, tells the sensor, and returns what happened (nothing if the city is full).
    std::optional<Disaster> simulate();

    // Thread-safe random number between lo and hi (both included).
    int roll(int lo, int hi);
    int nextIncidentNumber() { return ++incidentCounter_; }

private:
    std::mt19937 random_{std::random_device{}()};
    std::atomic<int> incidentCounter_{0};
    std::mutex randomMutex_;
    std::mutex simulateMutex_; // one disaster is created at a time
};

// allowedOrigin: one extra website (for example https://name.github.io) that may use the server.
// Empty keeps the server local-only.
void registerRoutes(httplib::Server& http, Server& app, const std::string& allowedOrigin = "");
