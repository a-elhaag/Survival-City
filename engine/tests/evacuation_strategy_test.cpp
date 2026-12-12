#include "../include/EvacuationStrategy.h"
#include <cassert>
#include <iostream>
#include <string>
#include <vector>

static Incident make(const char* id, const char* district, int severity, int people, int seconds) {
    Incident incident;
    incident.id = id;
    incident.district = district;
    incident.severity = severity;
    incident.peopleAtRisk = people;
    incident.secondsLeft = seconds;
    return incident;
}

static std::string ids(const std::vector<Incident>& incidents) {
    std::string result;
    for (const auto& incident : incidents) result += incident.id + " ";
    return result;
}

int main() {
    const std::vector<Incident> incidents{
        make("I1", "D1", 3, 50, 30), // severity does not change the order
        make("I2", "D2", 1, 10, 40),
        make("I3", "D3", 3, 20, 20),
        make("I4", "D4", 3, 20, 10),
    };

    EvacuationContext context;
    assert(context.planName() == "NearestFirst"); // default plan
    assert(ids(context.prioritize(incidents)) == "I1 I3 I2 I4 ");

    context.setPlan(std::make_unique<MostCriticalFirst>());
    assert(context.planName() == "MostCriticalFirst");
    assert(ids(context.prioritize(incidents)) == "I4 I3 I1 I2 "); // least time left goes first

    context.setPlan(std::make_unique<LargestGroupFirst>());
    assert(context.planName() == "LargestGroupFirst");
    assert(ids(context.prioritize(incidents)) == "I1 I3 I4 I2 "); // ties keep arrival order

    assert(context.prioritize({}).empty());

    bool rejected = false;
    try {
        context.setPlan(nullptr);
    } catch (const std::invalid_argument&) {
        rejected = true;
    }
    assert(rejected && context.planName() == "LargestGroupFirst");

    std::cout << "All strategy tests passed\n";
}
