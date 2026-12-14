#pragma once

#include "UnitFactory.h"

#include <cstddef>
#include <memory>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

using namespace std;

enum class DisasterType { Earthquake, Fire, Flood };

struct Incident {
    string id;                          // e.g. "I3"
    string district;                    // "D1" to "D6"
    DisasterType type = DisasterType::Earthquake;
    int severity = 1;
    int peopleAtRisk = 0;
    int secondsLeft = 0;                     // countdown in game rules
    optional<string> assignedUnit; // unit id, if one is responding
    bool resolved = false;
};

struct UnitInfo {
    string id;                          // e.g. "U1"
    string type;                        // Unit::type()
    string description;                 // Unit::description(), e.g. "Ambulance + Oxygen"
    optional<string> incident;     // incident id, if dispatched
    vector<string> capabilities;   // Unit::capabilities()
};

struct StateSnapshot {
    vector<UnitInfo> units;
    vector<Incident> incidents;
    size_t unitsAvailable = 0;
};

// Singleton: the one HQ. Owns all units and incidents.
// Every public method takes the same mutex, so the server threads see one state.
class EmergencyCenter {
public:
    static EmergencyCenter& getInstance() {
        static EmergencyCenter instance; // C++11: initialized once, thread-safe.
        return instance;
    }

    EmergencyCenter(const EmergencyCenter&) = delete;
    EmergencyCenter& operator=(const EmergencyCenter&) = delete;
    EmergencyCenter(EmergencyCenter&&) = delete;
    EmergencyCenter& operator=(EmergencyCenter&&) = delete;

    // Takes ownership of the unit and returns its new id.
    string addUnit(unique_ptr<Unit> unit) {
        if (!unit) throw invalid_argument("Missing unit");
        lock_guard<mutex> guard(mutex_);
        string id = "U" + to_string(++nextUnitId_);
        units_.push_back(UnitRecord{id, move(unit), nullopt});
        return id;
    }

    // Swaps in a freshly equipped unit under the same id. Only a unit that is at home can be refitted.
    bool refitUnit(const string& id, unique_ptr<Unit> unit) {
        if (!unit) throw invalid_argument("Missing unit");
        lock_guard<mutex> guard(mutex_);
        for (auto& record : units_) {
            if (record.id != id || record.incident) continue;
            record.unit = move(unit);
            return true;
        }
        return false;
    }

    // Removes a unit. Returns false if the id is unknown.
    bool removeUnit(const string& id) {
        lock_guard<mutex> guard(mutex_);
        for (auto it = units_.begin(); it != units_.end(); ++it) {
            if (it->id != id) continue;
            if (it->incident) {
                for (auto& incident : incidents_) {
                    if (incident.assignedUnit == id) incident.assignedUnit.reset();
                }
            }
            units_.erase(it);
            return true;
        }
        return false;
    }

    // First unit with no current incident, or nullopt if all are busy.
    optional<string> findFreeUnit() const {
        lock_guard<mutex> guard(mutex_);
        for (const auto& record : units_) {
            if (!record.incident) return record.id;
        }
        return nullopt;
    }

    // False if an incident with the same id already exists.
    bool addIncident(Incident incident) {
        lock_guard<mutex> guard(mutex_);
        for (const auto& existing : incidents_) {
            if (existing.id == incident.id) return false;
        }
        incidents_.push_back(move(incident));
        return true;
    }

    // Unresolved incidents, copied out so callers never hold references into the vector.
    vector<Incident> activeIncidents() const {
        lock_guard<mutex> guard(mutex_);
        vector<Incident> active;
        for (const auto& incident : incidents_) {
            if (!incident.resolved) active.push_back(incident);
        }
        return active;
    }

    // One second of game time: every call still waiting for help gets closer to its deadline.
    void tick() {
        lock_guard<mutex> guard(mutex_);
        for (auto& incident : incidents_) {
            if (!incident.resolved && !incident.assignedUnit && incident.secondsLeft > 0) --incident.secondsLeft;
        }
    }

    // Closes an incident and frees the unit assigned to it. False if unknown or already resolved.
    bool resolveIncident(const string& incidentId) {
        lock_guard<mutex> guard(mutex_);
        for (auto& incident : incidents_) {
            if (incident.id != incidentId || incident.resolved) continue;
            incident.resolved = true;
            if (incident.assignedUnit) {
                for (auto& record : units_) {
                    if (record.id == *incident.assignedUnit) record.incident.reset();
                }
                incident.assignedUnit.reset();
            }
            return true;
        }
        return false;
    }

    // Marks a free unit as responding to an active incident. False if the unit is busy or either id is unknown.
    bool assignUnit(const string& unitId, const string& incidentId) {
        lock_guard<mutex> guard(mutex_);
        Incident* target = nullptr;
        for (auto& incident : incidents_) {
            if (incident.id == incidentId && !incident.resolved) target = &incident;
        }
        if (!target) return false;
        for (auto& record : units_) {
            if (record.id != unitId) continue;
            if (record.incident) return false;
            record.incident = incidentId;
            if (!target->assignedUnit) target->assignedUnit = unitId;
            return true;
        }
        return false;
    }

    // Takes a unit off its incident again (used by Undo). False if the unit was not assigned.
    bool releaseUnit(const string& unitId) {
        lock_guard<mutex> guard(mutex_);
        for (auto& record : units_) {
            if (record.id != unitId || !record.incident) continue;
            for (auto& incident : incidents_) {
                if (incident.id == *record.incident && incident.assignedUnit == unitId) incident.assignedUnit.reset();
            }
            record.incident.reset();
            return true;
        }
        return false;
    }

    // Copy of everything GET /api/state needs.
    StateSnapshot snapshot() const {
        lock_guard<mutex> guard(mutex_);
        StateSnapshot state;
        for (const auto& record : units_) {
            state.units.push_back(UnitInfo{record.id, record.unit->type(), record.unit->description(), record.incident, record.unit->capabilities()});
            if (!record.incident) ++state.unitsAvailable;
        }
        state.incidents = incidents_;
        return state;
    }

private:
    struct UnitRecord {
        string id;
        unique_ptr<Unit> unit;
        optional<string> incident;
    };

    EmergencyCenter() = default;

    mutable mutex mutex_;
    vector<UnitRecord> units_;
    vector<Incident> incidents_;
    unsigned long nextUnitId_ = 0;
};
