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

protected:
    UnitDecorator(std::unique_ptr<Unit> unit, std::string equipment)
        : unit_(std::move(unit)), equipment_(std::move(equipment)) {
        if (!unit_) throw std::invalid_argument("Missing unit to upgrade");
    }

private:
    std::unique_ptr<Unit> unit_;
    std::string equipment_;
};

class OxygenUpgrade final : public UnitDecorator {
public:
    explicit OxygenUpgrade(std::unique_ptr<Unit> unit)
        : UnitDecorator(std::move(unit), "Oxygen") {}
};

class HeavyToolsUpgrade final : public UnitDecorator {
public:
    explicit HeavyToolsUpgrade(std::unique_ptr<Unit> unit)
        : UnitDecorator(std::move(unit), "Heavy Tools") {}
};

class MedicalKitUpgrade final : public UnitDecorator {
public:
    explicit MedicalKitUpgrade(std::unique_ptr<Unit> unit)
        : UnitDecorator(std::move(unit), "Medical Kit") {}
};
