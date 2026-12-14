#include "../include/Needs.h"

#include <cassert>

using namespace std;

int main() {
    Incident fire;
    fire.type = DisasterType::Fire;
    fire.severity = 2;
    assert(!isSevere(fire));
    assert(teamMatches({"FireTruck+Oxygen", "Police", "Ambulance"}, needsFor(fire)));
    assert(!teamMatches({"FireTruck", "Police", "Ambulance"}, needsFor(fire))); // equipment missing

    fire.severity = 3;
    assert(needsFor(fire).size() == 4);
    assert(teamMatches({"Police", "Ambulance+Medical Kit", "FireTruck+Oxygen", "FireTruck+Oxygen"}, needsFor(fire)));
    assert(!teamMatches({"Police", "Ambulance+Medical Kit", "FireTruck+Oxygen"}, needsFor(fire))); // one truck short

    Incident quake;
    quake.type = DisasterType::Earthquake;
    assert(teamMatches({"Police", "Ambulance", "FireTruck+Heavy Tools"}, needsFor(quake)));
}
