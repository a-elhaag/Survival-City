#include "../include/UnitFactory.h"
#include <cassert>

using namespace std;

int main() {
    const RescueGarage& garage = UnitFactory::garageFor("Fire Truck");
    assert(&garage == &UnitFactory::garageFor("FireTruck"));
    int preparations = 0;
    auto prepared = garage.prepareUnit([&](unique_ptr<Unit> unit) {
        assert(dynamic_cast<FireTruck*>(unit.get()));
        ++preparations;
        return unit;
    });
    assert(preparations == 1 && prepared->type() == "FireTruck");
    auto ambulance = UnitFactory::create("Ambulance");
    auto second = UnitFactory::create("Ambulance");
    assert(dynamic_cast<Ambulance*>(ambulance.get()));
    assert(ambulance->type() == "Ambulance" && ambulance.get() != second.get());
    for (auto name : {"FireTruck", "Fire Truck"}) {
        auto truck = UnitFactory::create(name);
        assert(dynamic_cast<FireTruck*>(truck.get()));
        assert(truck->type() == "FireTruck" && truck->description() == "Fire Truck");
    }
    assert(dynamic_cast<Police*>(UnitFactory::create("Police").get()));
    for (auto invalid : {"", "Boat"}) {
        try { UnitFactory::create(invalid); }
        catch (const invalid_argument&) { continue; }
        return 1;
    }
}
