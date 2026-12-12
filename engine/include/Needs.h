#pragma once

#include "EmergencyCenter.h"

#include <algorithm>
#include <string>
#include <vector>

// What a call asks for. Each entry is a unit type, optionally "+" one piece of equipment.
// The game keeps the same table in web/js/api.js.
inline bool isSevere(const Incident& incident) { return incident.severity >= 3; }

inline std::vector<std::string> needsFor(const Incident& incident) {
    const bool severe = isSevere(incident);
    const std::string truck = incident.type == DisasterType::Earthquake ? "FireTruck+Heavy Tools" : "FireTruck+Oxygen";
    std::vector<std::string> needs{"Police", severe ? "Ambulance+Medical Kit" : "Ambulance", truck};
    // A severe call takes one more vehicle: more police for a flood, a second truck otherwise.
    if (severe) needs.push_back(incident.type == DisasterType::Flood ? std::string("Police") : truck);
    return needs;
}

// True when the team is exactly what the call asks for, in any order.
inline bool teamMatches(std::vector<std::string> team, std::vector<std::string> needs) {
    std::sort(team.begin(), team.end());
    std::sort(needs.begin(), needs.end());
    return team == needs;
}
