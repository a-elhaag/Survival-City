#include "../include/UnitDecorator.h"
#include <cassert>

using namespace std;

int main() {
    // One upgrade adds its equipment and keeps the unit type.
    unique_ptr<Unit> unit = UnitFactory::create("Ambulance");
    unit = make_unique<OxygenUpgrade>(move(unit));
    assert(unit->type() == "Ambulance");
    assert(unit->description() == "Ambulance + Oxygen");

    // Upgrades stack in the order they are applied.
    unit = make_unique<HeavyToolsUpgrade>(move(unit));
    unit = make_unique<MedicalKitUpgrade>(move(unit));
    assert(unit->type() == "Ambulance");
    assert(unit->description() == "Ambulance + Oxygen + Heavy Tools + Medical Kit");

    // Each upgrade adds its own capability to what the unit already does.
    assert((unit->capabilities() == vector<string>{
        "Carry the injured", "Help people breathe", "Clear rubble", "Give first aid"}));

    // The factory's equip hook accepts a decorator.
    auto truck = UnitFactory::garageFor("FireTruck").prepareUnit(
        [](unique_ptr<Unit> plain) -> unique_ptr<Unit> {
            return make_unique<HeavyToolsUpgrade>(move(plain));
        });
    assert(truck->type() == "FireTruck");
    assert(truck->description() == "Fire Truck + Heavy Tools");

    // There must be a unit to upgrade.
    try { OxygenUpgrade empty(nullptr); }
    catch (const invalid_argument&) { return 0; }
    return 1;
}
