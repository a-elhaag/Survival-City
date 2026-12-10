# Survival City

**A disaster-response game built around six C++ design patterns.** You command a city with six districts and one emergency headquarters. When an earthquake, fire, or flood hits, you decide which rescue unit to equip, where to send it, and whether to recall it before another district needs help.

![Animated concept preview. An earthquake appears in D3. Ambulance A1 travels from HQ to D3. Undo recalls A1 while the incident stays active.](docs/media/dispatch-preview.gif)

*Concept animation of a dispatch and recall. The planned game client renders the city in 3D.*

## One call from District 3

1. An earthquake hits **D3**. The disaster sensor alerts the hospital, fire station, police, and city display.
2. At **HQ**, you choose an ambulance and add oxygen and a medical kit. Each upgrade appears on the same unit.
3. You dispatch the ambulance to D3. If you sent the wrong unit, **Undo** recalls the last dispatched unit if its assignment is still active. The incident still needs a response.
4. A flood hits another district. Switch the evacuation plan from **Nearest First** to **Most Critical First** or **Largest Group First** as priorities change.

## How the design patterns fit

| Pattern | Role in the engine | Player-visible effect |
| --- | --- | --- |
| **Factory Method** | Each rescue garage overrides `createUnit()` to build an ambulance, fire truck, or police unit. | Choose a unit type in the garage. |
| **Decorator** | Equipment wraps a unit and adds its own capability and description. | Combine oxygen, heavy tools, and medical kits. |
| **Singleton** | `EmergencyCenter` owns the shared roster and incidents. | HQ and the dispatch panel refer to the same units. |
| **Command** | `DispatchCommand` records an assignment. `OrderManager` tracks successful orders and reverses the latest one when possible. | Dispatch a vehicle or recall it with Undo. |
| **Strategy** | The evacuation context delegates prioritization to the selected plan. | Switch playbook cards as the crisis changes. |
| **Observer** | The sensor notifies subscribed departments and the event stream. | One incident updates the map, alerts, and event log. |

## Project status

The default branch currently contains the engine and web-client skeleton. The first two engine contributions and their standalone C++17 tests are available for review:

- [Factory Method implementation and tests (PR #1)](https://github.com/a-elhaag/Survival-City/pull/1)
- [Dispatch, history, and undo tests (PR #2)](https://github.com/a-elhaag/Survival-City/pull/2)

To run the factory tests from a local clone with a C++17 compiler, use a clean checkout:

```sh
git fetch origin feat/unit-factory
git switch --detach FETCH_HEAD
g++ -std=c++17 -Wall -Wextra -pedantic engine/tests/unit_factory_test.cpp -o factory_test
./factory_test
```

The test executable exits successfully without printing output when its assertions pass.

## Engine and browser

The C++ engine owns units, incidents, dispatch history, and evacuation policy. The planned HTML, CSS, and JavaScript client sends player actions over HTTP and listens for updates through Server-Sent Events. Three.js draws the city; the client handles vehicle motion, countdowns, and scoring.

| Location | Responsibility |
| --- | --- |
| [engine/include](engine/include/) | Domain objects and pattern interfaces |
| [engine/src](engine/src/) | Server startup, HTTP routes, and event delivery |
| [web](web/) | City scene, controls, and alerts |

## Team

| Contributor | Responsibility |
| --- | --- |
| Farida | Factory Method and Command |
| Sohaila | Decorator, game interface, and animation |
| Anas | Singleton and HTTP server |
| Youstina | Evacuation strategies |
| Ruba | Disaster sensor and observers |

[MIT License](LICENSE)
