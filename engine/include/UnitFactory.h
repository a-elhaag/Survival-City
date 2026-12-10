#pragma once

#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>

class Unit {
public:
    virtual ~Unit() = default;
    virtual std::string type() const = 0;
    virtual std::string description() const = 0;
};

class Ambulance final : public Unit {
public:
    std::string type() const override { return "Ambulance"; }
    std::string description() const override { return "Ambulance"; }
};

class FireTruck final : public Unit {
public:
    std::string type() const override { return "FireTruck"; }
    std::string description() const override { return "Fire Truck"; }
};

class Police final : public Unit {
public:
    std::string type() const override { return "Police"; }
    std::string description() const override { return "Police"; }
};

class UnitFactory {
public:
    static std::unique_ptr<Unit> create(std::string_view type) {
        if (type == "Ambulance") return std::make_unique<Ambulance>();
        if (type == "FireTruck" || type == "Fire Truck") return std::make_unique<FireTruck>();
        if (type == "Police") return std::make_unique<Police>();
        throw std::invalid_argument("Unknown rescue unit type: " + std::string(type));
    }
};
