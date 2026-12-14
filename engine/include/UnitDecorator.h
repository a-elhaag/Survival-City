#pragma once

#include "UnitFactory.h"

#include <memory>
#include <stdexcept>
#include <string>
#include <utility>

using namespace std;

// Decorator: wraps a Unit and is itself a Unit, so upgrades can stack.
class UnitDecorator : public Unit {
public:
    // Equipment never changes what kind of unit this is.
    string type() const override { return unit_->type(); }

    string description() const override {
        return unit_->description() + " + " + equipment_;
    }

    // The wrapped unit's abilities, plus the one this equipment brings.
    vector<string> capabilities() const override {
        auto all = unit_->capabilities();
        all.push_back(capability_);
        return all;
    }

protected:
    UnitDecorator(unique_ptr<Unit> unit, string equipment, string capability)
        : unit_(move(unit)), equipment_(move(equipment)), capability_(move(capability)) {
        if (!unit_) throw invalid_argument("Missing unit to upgrade");
    }

private:
    unique_ptr<Unit> unit_;
    string equipment_;
    string capability_;
};

class OxygenUpgrade final : public UnitDecorator {
public:
    explicit OxygenUpgrade(unique_ptr<Unit> unit)
        : UnitDecorator(move(unit), "Oxygen", "Help people breathe") {}
};

class HeavyToolsUpgrade final : public UnitDecorator {
public:
    explicit HeavyToolsUpgrade(unique_ptr<Unit> unit)
        : UnitDecorator(move(unit), "Heavy Tools", "Clear rubble") {}
};

class MedicalKitUpgrade final : public UnitDecorator {
public:
    explicit MedicalKitUpgrade(unique_ptr<Unit> unit)
        : UnitDecorator(move(unit), "Medical Kit", "Give first aid") {}
};
