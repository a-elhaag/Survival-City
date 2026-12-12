#include "../include/UnitDecorator.h"
#include <cassert>

int main() {
    // One upgrade adds its equipment and keeps the unit type.
    std::unique_ptr<Unit> unit = UnitFactory::create("Ambulance");
    unit = std::make_unique<OxygenUpgrade>(std::move(unit));
    assert(unit->type() == "Ambulance");
    assert(unit->description() == "Ambulance + Oxygen");

    // Upgrades stack in the order they are applied.
    unit = std::make_unique<HeavyToolsUpgrade>(std::move(unit));
    unit = std::make_unique<MedicalKitUpgrade>(std::move(unit));
    assert(unit->type() == "Ambulance");
    assert(unit->description() == "Ambulance + Oxygen + Heavy Tools + Medical Kit");

    // Each upgrade adds its own capability to what the unit already does.
    assert((unit->capabilities() == std::vector<std::string>{
        "Carry the injured", "Help people breathe", "Clear rubble", "Give first aid"}));

    // The factory's equip hook accepts a decorator.
    auto truck = UnitFactory::garageFor("FireTruck").prepareUnit(
        [](std::unique_ptr<Unit> plain) -> std::unique_ptr<Unit> {
            return std::make_unique<HeavyToolsUpgrade>(std::move(plain));
        });
    assert(truck->type() == "FireTruck");
    assert(truck->description() == "Fire Truck + Heavy Tools");

    // There must be a unit to upgrade.
    try { OxygenUpgrade empty(nullptr); }
    catch (const std::invalid_argument&) { return 0; }
    return 1;
}
