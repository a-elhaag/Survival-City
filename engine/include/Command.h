#pragma once

#include "EmergencyCenter.h"

#include <memory>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

// One record per unit, owned by HQ independently of its equipment wrappers.
// HQ resolves the unit and active incident IDs before constructing the command.
class DispatchAssignment {
    friend class DispatchCommand;
    mutable std::mutex mutex_;
    std::shared_ptr<const std::string> incident_;

public:
    std::optional<std::string> currentIncident() const {
        std::lock_guard<std::mutex> guard(mutex_);
        if (!incident_) return std::nullopt;
        return *incident_;
    }

    // HQ calls this when the unit finishes its current incident.
    bool finish(const std::string& incidentId) {
        std::lock_guard<std::mutex> guard(mutex_);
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
    std::shared_ptr<DispatchAssignment> unit_;
    // Identity distinguishes successive dispatches, even to the same incident.
    std::shared_ptr<const std::string> dispatch_;
    EmergencyCenter* hq_ = nullptr; // when set, the order also moves the unit at HQ
    std::string unitId_;

public:
    DispatchCommand(std::shared_ptr<DispatchAssignment> unit, std::string incidentId)
        : unit_(std::move(unit)), dispatch_(std::make_shared<const std::string>(std::move(incidentId))) {
        if (!unit_ || dispatch_->empty()) throw std::invalid_argument("Dispatch requires a unit and incident ID");
    }
    // Carries the order out at HQ too, so execute() and undo() keep HQ and the record in step.
    DispatchCommand(std::shared_ptr<DispatchAssignment> unit, std::string incidentId,
                    EmergencyCenter& hq, std::string unitId)
        : DispatchCommand(std::move(unit), std::move(incidentId)) {
        hq_ = &hq;
        unitId_ = std::move(unitId);
    }
    DispatchCommand(const DispatchCommand&) = delete;
    DispatchCommand& operator=(const DispatchCommand&) = delete;

    bool execute() override {
        std::lock_guard<std::mutex> guard(unit_->mutex_);
        if (unit_->incident_) return false;
        if (hq_ && !hq_->assignUnit(unitId_, *dispatch_)) return false;
        unit_->incident_ = dispatch_;
        return true;
    }

    bool undo() override {
        std::lock_guard<std::mutex> guard(unit_->mutex_);
        if (unit_->incident_ != dispatch_) return false;
        if (hq_ && !hq_->releaseUnit(unitId_)) return false;
        unit_->incident_.reset();
        return true;
    }
};

class OrderManager {
    std::mutex mutex_;
    std::vector<std::unique_ptr<Command>> history_;

public:
    bool issue(std::unique_ptr<Command> order) {
        if (!order) throw std::invalid_argument("Missing order");
        std::lock_guard<std::mutex> guard(mutex_);
        history_.push_back(std::move(order)); // Allocate before changing assignment.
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
        std::lock_guard<std::mutex> guard(mutex_);
        if (history_.empty()) return false;
        bool reversed = history_.back()->undo();
        history_.pop_back(); // A completed dispatch consumes its own undo attempt.
        return reversed;
    }
};
