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

using namespace std;

// Strategy: the interface every evacuation plan implements.
class EvacuationStrategy {
public:
    virtual ~EvacuationStrategy() = default;
    virtual string name() const = 0; // shown on the playbook card
    // Returns the incidents in rescue order. Equal ranks keep their arrival order.
    virtual vector<Incident> order(vector<Incident> incidents) const = 0;
};

// Concrete strategies: each one is a complete ordering algorithm.
class NearestFirst final : public EvacuationStrategy {
    // Distance from HQ in city units. Must match the game's map (FROM_HQ in web/js/api.js).
    static int distance(const string& district) {
        static const map<string, int> fromHq{
            {"D1", 17}, {"D2", 30}, {"D3", 26}, {"D4", 36}, {"D5", 26}, {"D6", 12}};
        auto found = fromHq.find(district);
        return found == fromHq.end() ? numeric_limits<int>::max() : found->second; // unknown: last
    }

public:
    string name() const override { return "NearestFirst"; }
    vector<Incident> order(vector<Incident> incidents) const override {
        stable_sort(incidents.begin(), incidents.end(),
            [](const Incident& a, const Incident& b) {
                return distance(a.district) < distance(b.district);
            });
        return incidents;
    }
};

class MostCriticalFirst final : public EvacuationStrategy {
public:
    string name() const override { return "MostCriticalFirst"; }
    vector<Incident> order(vector<Incident> incidents) const override {
        stable_sort(incidents.begin(), incidents.end(),
            [](const Incident& a, const Incident& b) {
                return a.secondsLeft < b.secondsLeft; // the same rule the game shows: least time left
            });
        return incidents;
    }
};

class LargestGroupFirst final : public EvacuationStrategy {
public:
    string name() const override { return "LargestGroupFirst"; }
    vector<Incident> order(vector<Incident> incidents) const override {
        stable_sort(incidents.begin(), incidents.end(),
            [](const Incident& a, const Incident& b) {
                return a.peopleAtRisk > b.peopleAtRisk;
            });
        return incidents;
    }
};

// Context: holds the current plan and can swap it at runtime.
class EvacuationContext {
    mutable mutex mutex_;
    unique_ptr<EvacuationStrategy> plan_ = make_unique<NearestFirst>();

public:
    void setPlan(unique_ptr<EvacuationStrategy> plan) {
        if (!plan) throw invalid_argument("Missing plan");
        lock_guard<mutex> guard(mutex_);
        plan_ = move(plan);
    }

    string planName() const {
        lock_guard<mutex> guard(mutex_);
        return plan_->name();
    }

    vector<Incident> prioritize(vector<Incident> incidents) const {
        lock_guard<mutex> guard(mutex_);
        return plan_->order(move(incidents));
    }
};
