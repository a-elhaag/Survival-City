#pragma once

#include "EmergencyCenter.h"

#include <memory>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

using namespace std;

// One record per unit, owned by HQ independently of its equipment wrappers.
// HQ resolves the unit and active incident IDs before constructing the command.
class DispatchAssignment {
    friend class DispatchCommand;
    mutable mutex mutex_;
    shared_ptr<const string> incident_;

public:
    optional<string> currentIncident() const {
        lock_guard<mutex> guard(mutex_);
        if (!incident_) return nullopt;
        return *incident_;
    }

    // HQ calls this when the unit finishes its current incident.
    bool finish(const string& incidentId) {
        lock_guard<mutex> guard(mutex_);
        if (!incident_ || *incident_ != incidentId) return false;
        incident_.reset();
        return true;
    }
};

class Command {
public:
    virtual ~Command() = default;
    virtual bool execute() = 0;
    // False means this command no longer has an effect to reverse.
    virtual bool undo() = 0;
};

class DispatchCommand final : public Command {
    shared_ptr<DispatchAssignment> unit_;
    // Identity distinguishes successive dispatches, even to the same incident.
    shared_ptr<const string> dispatch_;
    EmergencyCenter* hq_ = nullptr; // when set, the order also moves the unit at HQ
    string unitId_;

public:
    DispatchCommand(shared_ptr<DispatchAssignment> unit, string incidentId)
        : unit_(move(unit)), dispatch_(make_shared<const string>(move(incidentId))) {
        if (!unit_ || dispatch_->empty()) throw invalid_argument("Dispatch requires a unit and incident ID");
    }
    // Carries the order out at HQ too, so execute() and undo() keep HQ and the record in step.
    DispatchCommand(shared_ptr<DispatchAssignment> unit, string incidentId,
                    EmergencyCenter& hq, string unitId)
        : DispatchCommand(move(unit), move(incidentId)) {
        hq_ = &hq;
        unitId_ = move(unitId);
    }
    DispatchCommand(const DispatchCommand&) = delete;
    DispatchCommand& operator=(const DispatchCommand&) = delete;

    bool execute() override {
        lock_guard<mutex> guard(unit_->mutex_);
        if (unit_->incident_) return false;
        if (hq_ && !hq_->assignUnit(unitId_, *dispatch_)) return false;
        unit_->incident_ = dispatch_;
        return true;
    }

    bool undo() override {
        lock_guard<mutex> guard(unit_->mutex_);
        if (unit_->incident_ != dispatch_) return false;
        if (hq_ && !hq_->releaseUnit(unitId_)) return false;
        unit_->incident_.reset();
        return true;
    }
};

class OrderManager {
    mutex mutex_;
    vector<unique_ptr<Command>> history_;

public:
    bool issue(unique_ptr<Command> order) {
        if (!order) throw invalid_argument("Missing order");
        lock_guard<mutex> guard(mutex_);
        history_.push_back(move(order)); // Allocate before changing assignment.
        try {
            if (history_.back()->execute()) return true;
        } catch (...) {
            history_.pop_back();
            throw;
        }
        history_.pop_back();
        return false;
    }

    bool undoLast() {
        lock_guard<mutex> guard(mutex_);
        if (history_.empty()) return false;
        bool reversed = history_.back()->undo();
        history_.pop_back(); // A completed dispatch consumes its own undo attempt.
        return reversed;
    }
};
