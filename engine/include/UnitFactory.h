#pragma once

#include <functional>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

class Unit {
public:
    virtual ~Unit() = default;
    virtual std::string type() const = 0;
    virtual std::string description() const = 0;
    virtual std::vector<std::string> capabilities() const { return {}; } // what the unit can do
};

class Ambulance final : public Unit {
public:
    std::string type() const override { return "Ambulance"; }
    std::string description() const override { return "Ambulance"; }
    std::vector<std::string> capabilities() const override { return {"Carry the injured"}; }
};

class FireTruck final : public Unit {
public:
    std::string type() const override { return "FireTruck"; }
    std::string description() const override { return "Fire Truck"; }
    std::vector<std::string> capabilities() const override { return {"Fight fires"}; }
};

class Police final : public Unit {
public:
    std::string type() const override { return "Police"; }
    std::string description() const override { return "Police"; }
    std::vector<std::string> capabilities() const override { return {"Secure the area"}; }
};

class RescueGarage {
public:
    using EquipUnit = std::function<std::unique_ptr<Unit>(std::unique_ptr<Unit>)>;
    virtual ~RescueGarage() = default;

    std::unique_ptr<Unit> prepareUnit(const EquipUnit& equip = {}) const {
        auto unit = createUnit();
        if (equip) return equip(std::move(unit));
        return unit;
    }

protected:
    virtual std::unique_ptr<Unit> createUnit() const = 0;
};

class AmbulanceGarage final : public RescueGarage {
    std::unique_ptr<Unit> createUnit() const override {
        return std::make_unique<Ambulance>();
    }
};

class FireTruckGarage final : public RescueGarage {
    std::unique_ptr<Unit> createUnit() const override {
        return std::make_unique<FireTruck>();
    }
};

class PoliceGarage final : public RescueGarage {
    std::unique_ptr<Unit> createUnit() const override {
        return std::make_unique<Police>();
    }
};

class UnitFactory {
public:
    static const RescueGarage& garageFor(std::string_view type) {
        static const AmbulanceGarage ambulance;
        static const FireTruckGarage fireTruck;
        static const PoliceGarage police;
        if (type == "Ambulance") return ambulance;
        if (type == "FireTruck" || type == "Fire Truck") return fireTruck;
        if (type == "Police") return police;
        throw std::invalid_argument("Unknown rescue unit type: " + std::string(type));
    }

    static std::unique_ptr<Unit> create(std::string_view type) {
        return garageFor(type).prepareUnit();
    }
};
