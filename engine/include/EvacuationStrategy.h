#pragma once

#include "EmergencyCenter.h"

#include <algorithm>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

// Strategy: how to rank the incidents waiting for rescue.
class EvacuationStrategy {
public:
    virtual ~EvacuationStrategy() = default;
    virtual std::string name() const = 0;
    // True if a must be handled before b.
    virtual bool before(const Incident& a, const Incident& b) const = 0;

    // Incidents that rank equally keep the order they arrived in.
    std::vector<Incident> order(std::vector<Incident> incidents) const {
        std::stable_sort(incidents.begin(), incidents.end(),
            [this](const Incident& a, const Incident& b) { return before(a, b); });
        return incidents;
    }
};

class NearestFirst final : public EvacuationStrategy {
    // Road distance from HQ. Must match the city map.
    static int distance(const std::string& district) {
        if (district == "D2" || district == "D5") return 1;
        return 2;
    }

public:
    std::string name() const override { return "NearestFirst"; }
    bool before(const Incident& a, const Incident& b) const override {
        return distance(a.district) < distance(b.district);
    }
};

class MostCriticalFirst final : public EvacuationStrategy {
public:
    std::string name() const override { return "MostCriticalFirst"; }
    bool before(const Incident& a, const Incident& b) const override {
        if (a.severity != b.severity) return a.severity > b.severity;
        return a.secondsLeft < b.secondsLeft;
    }
};

class LargestGroupFirst final : public EvacuationStrategy {
public:
    std::string name() const override { return "LargestGroupFirst"; }
    bool before(const Incident& a, const Incident& b) const override {
        return a.peopleAtRisk > b.peopleAtRisk;
    }
};

// Context: holds the current plan and can swap it at runtime.
class EvacuationContext {
    mutable std::mutex mutex_;
    std::unique_ptr<EvacuationStrategy> plan_ = std::make_unique<NearestFirst>();

public:
    void setPlan(std::unique_ptr<EvacuationStrategy> plan) {
        if (!plan) throw std::invalid_argument("Missing plan");
        std::lock_guard<std::mutex> guard(mutex_);
        plan_ = std::move(plan);
    }

    std::string planName() const {
        std::lock_guard<std::mutex> guard(mutex_);
        return plan_->name();
    }

    std::vector<Incident> prioritize(std::vector<Incident> incidents) const {
        std::lock_guard<std::mutex> guard(mutex_);
        return plan_->order(std::move(incidents));
    }
};
