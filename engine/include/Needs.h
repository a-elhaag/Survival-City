#pragma once

#include "EmergencyCenter.h"

#include <algorithm>
#include <string>
#include <vector>

using namespace std;

// What a call asks for. Each entry is a unit type, optionally "+" one piece of equipment.
// The game keeps the same table in web/js/api.js.
inline bool isSevere(const Incident& incident) { return incident.severity >= 3; }

inline vector<string> needsFor(const Incident& incident) {
    const bool severe = isSevere(incident);
    const string truck = incident.type == DisasterType::Earthquake ? "FireTruck+Heavy Tools" : "FireTruck+Oxygen";
    vector<string> needs{"Police", severe ? "Ambulance+Medical Kit" : "Ambulance", truck};
    // A severe call takes one more vehicle: more police for a flood, a second truck otherwise.
    if (severe) needs.push_back(incident.type == DisasterType::Flood ? string("Police") : truck);
    return needs;
}

// True when the team is exactly what the call asks for, in any order.
inline bool teamMatches(vector<string> team, vector<string> needs) {
    sort(team.begin(), team.end());
    sort(needs.begin(), needs.end());
    return team == needs;
}
