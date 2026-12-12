#pragma once

#include "UnitFactory.h"

#include <memory>
#include <stdexcept>
#include <string>
#include <utility>

// Decorator: wraps a Unit and is itself a Unit, so upgrades can stack.
class UnitDecorator : public Unit {
public:
    // Equipment never changes what kind of unit this is.
    std::string type() const override { return unit_->type(); }

    std::string description() const override {
        return unit_->description() + " + " + equipment_;
    }

    // The wrapped unit's abilities, plus the one this equipment brings.
    std::vector<std::string> capabilities() const override {
        auto all = unit_->capabilities();
        all.push_back(capability_);
        return all;
    }

protected:
    UnitDecorator(std::unique_ptr<Unit> unit, std::string equipment, std::string capability)
        : unit_(std::move(unit)), equipment_(std::move(equipment)), capability_(std::move(capability)) {
        if (!unit_) throw std::invalid_argument("Missing unit to upgrade");
    }

private:
    std::unique_ptr<Unit> unit_;
    std::string equipment_;
    std::string capability_;
};

class OxygenUpgrade final : public UnitDecorator {
public:
    explicit OxygenUpgrade(std::unique_ptr<Unit> unit)
        : UnitDecorator(std::move(unit), "Oxygen", "Help people breathe") {}
};

class HeavyToolsUpgrade final : public UnitDecorator {
public:
    explicit HeavyToolsUpgrade(std::unique_ptr<Unit> unit)
        : UnitDecorator(std::move(unit), "Heavy Tools", "Clear rubble") {}
};

class MedicalKitUpgrade final : public UnitDecorator {
public:
    explicit MedicalKitUpgrade(std::unique_ptr<Unit> unit)
        : UnitDecorator(std::move(unit), "Medical Kit", "Give first aid") {}
};
