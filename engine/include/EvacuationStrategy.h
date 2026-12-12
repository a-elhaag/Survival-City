#pragma once

#include "EmergencyCenter.h"

#include <algorithm>
#include <limits>
#include <map>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

// Strategy: the interface every evacuation plan implements.
class EvacuationStrategy {
public:
    virtual ~EvacuationStrategy() = default;
    virtual std::string name() const = 0; // shown on the playbook card
    // Returns the incidents in rescue order. Equal ranks keep their arrival order.
    virtual std::vector<Incident> order(std::vector<Incident> incidents) const = 0;
};

// Concrete strategies: each one is a complete ordering algorithm.
class NearestFirst final : public EvacuationStrategy {
    // Distance from HQ in city units. Must match the game's map (FROM_HQ in web/js/api.js).
    static int distance(const std::string& district) {
        static const std::map<std::string, int> fromHq{
            {"D1", 17}, {"D2", 30}, {"D3", 26}, {"D4", 36}, {"D5", 26}, {"D6", 12}};
        auto found = fromHq.find(district);
        return found == fromHq.end() ? std::numeric_limits<int>::max() : found->second; // unknown: last
    }

public:
    std::string name() const override { return "NearestFirst"; }
    std::vector<Incident> order(std::vector<Incident> incidents) const override {
        std::stable_sort(incidents.begin(), incidents.end(),
            [](const Incident& a, const Incident& b) {
                return distance(a.district) < distance(b.district);
            });
        return incidents;
    }
};

class MostCriticalFirst final : public EvacuationStrategy {
public:
    std::string name() const override { return "MostCriticalFirst"; }
    std::vector<Incident> order(std::vector<Incident> incidents) const override {
        std::stable_sort(incidents.begin(), incidents.end(),
            [](const Incident& a, const Incident& b) {
                if (a.severity != b.severity) return a.severity > b.severity;
                return a.secondsLeft < b.secondsLeft;
            });
        return incidents;
    }
};

class LargestGroupFirst final : public EvacuationStrategy {
public:
    std::string name() const override { return "LargestGroupFirst"; }
    std::vector<Incident> order(std::vector<Incident> incidents) const override {
        std::stable_sort(incidents.begin(), incidents.end(),
            [](const Incident& a, const Incident& b) {
                return a.peopleAtRisk > b.peopleAtRisk;
            });
        return incidents;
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
