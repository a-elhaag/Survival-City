#include "../include/EmergencyCenter.h"
#include <cassert>
#include <set>
#include <thread>
#include <type_traits>
#include <vector>

static_assert(!std::is_copy_constructible_v<EmergencyCenter>);
static_assert(!std::is_move_constructible_v<EmergencyCenter>);

int main() {
    auto& first = EmergencyCenter::getInstance();
    auto& second = EmergencyCenter::getInstance();
    assert(&first == &second);

    EmergencyCenter& center = first;
    assert(center.snapshot().units.empty());
    assert(!center.findFreeUnit());

    std::string ambulance = center.addUnit(UnitFactory::create("Ambulance"));
    assert(center.findFreeUnit() == ambulance);
    assert(center.snapshot().unitsAvailable == 1);

    Incident quake;
    quake.id = "I1";
    quake.district = "D3";
    quake.type = DisasterType::Earthquake;
    quake.peopleAtRisk = 5;
    assert(center.addIncident(quake));
    assert(!center.addIncident(quake));          // duplicate id
    assert(center.activeIncidents().size() == 1);

    assert(center.resolveIncident("I1"));
    assert(!center.resolveIncident("I1"));       // already resolved
    assert(center.activeIncidents().empty());
    assert(!center.removeUnit("missing"));
    assert(center.removeUnit(ambulance));
    assert(center.snapshot().units.empty());

    // Concurrent addUnit: no unit may be lost, every id must be unique.
    constexpr int threads = 8;
    constexpr int perThread = 1000;
    std::vector<std::thread> workers;
    for (int t = 0; t < threads; ++t) {
        workers.emplace_back([&center] {
            for (int i = 0; i < perThread; ++i) {
                center.addUnit(UnitFactory::create("Police"));
            }
        });
    }
    for (auto& worker : workers) worker.join();

    StateSnapshot state = center.snapshot();
    assert(state.units.size() == static_cast<std::size_t>(threads * perThread));
    assert(state.unitsAvailable == state.units.size());
    std::set<std::string> ids;
    for (const auto& unit : state.units) ids.insert(unit.id);
    assert(ids.size() == state.units.size());

    // The countdown runs while a call waits, stops once help is on the way, and never goes below zero.
    Incident slow;
    slow.id = "T1";
    slow.secondsLeft = 3;
    assert(center.addIncident(slow));
    const std::string crew = center.addUnit(UnitFactory::create("Police"));
    const auto left = [&] { return center.activeIncidents().back().secondsLeft; };
    center.tick();
    assert(left() == 2);
    assert(center.assignUnit(crew, "T1"));
    center.tick();
    assert(left() == 2);
    assert(center.releaseUnit(crew));
    for (int i = 0; i < 5; ++i) center.tick();
    assert(left() == 0);

    // Equipment can be changed only while the unit is at home.
    const std::string spare = EmergencyCenter::getInstance().addUnit(UnitFactory::create("Police"));
    assert(EmergencyCenter::getInstance().refitUnit(spare, UnitFactory::create("Police")));
    assert(!EmergencyCenter::getInstance().refitUnit("nobody", UnitFactory::create("Police")));
    return 0;
}
