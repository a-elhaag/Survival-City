#pragma once

#include <functional>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

using namespace std;

class Unit {
public:
    virtual ~Unit() = default;
    virtual string type() const = 0;
    virtual string description() const = 0;
    virtual vector<string> capabilities() const { return {}; } // what the unit can do
};

class Ambulance final : public Unit {
public:
    string type() const override { return "Ambulance"; }
    string description() const override { return "Ambulance"; }
    vector<string> capabilities() const override { return {"Carry the injured"}; }
};

class FireTruck final : public Unit {
public:
    string type() const override { return "FireTruck"; }
    string description() const override { return "Fire Truck"; }
    vector<string> capabilities() const override { return {"Fight fires"}; }
};

class Police final : public Unit {
public:
    string type() const override { return "Police"; }
    string description() const override { return "Police"; }
    vector<string> capabilities() const override { return {"Secure the area"}; }
};

class RescueGarage {
public:
    using EquipUnit = function<unique_ptr<Unit>(unique_ptr<Unit>)>;
    virtual ~RescueGarage() = default;

    unique_ptr<Unit> prepareUnit(const EquipUnit& equip = {}) const {
        auto unit = createUnit();
        if (equip) return equip(move(unit));
        return unit;
    }

protected:
    virtual unique_ptr<Unit> createUnit() const = 0;
};

class AmbulanceGarage final : public RescueGarage {
    unique_ptr<Unit> createUnit() const override {
        return make_unique<Ambulance>();
    }
};

class FireTruckGarage final : public RescueGarage {
    unique_ptr<Unit> createUnit() const override {
        return make_unique<FireTruck>();
    }
};

class PoliceGarage final : public RescueGarage {
    unique_ptr<Unit> createUnit() const override {
        return make_unique<Police>();
    }
};

class UnitFactory {
public:
    static const RescueGarage& garageFor(string_view type) {
        static const AmbulanceGarage ambulance;
        static const FireTruckGarage fireTruck;
        static const PoliceGarage police;
        if (type == "Ambulance") return ambulance;
        if (type == "FireTruck" || type == "Fire Truck") return fireTruck;
        if (type == "Police") return police;
        throw invalid_argument("Unknown rescue unit type: " + string(type));
    }

    static unique_ptr<Unit> create(string_view type) {
        return garageFor(type).prepareUnit();
    }
};
