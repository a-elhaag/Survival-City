# Survival City

**A disaster-response game built around six C++ design patterns.** You command a city with six districts and one emergency headquarters. When an earthquake, fire, or flood hits, you decide which rescue unit to equip, where to send it, and whether to recall it before another district needs help.

![Animated concept preview. An earthquake appears in D3. Ambulance A1 travels from HQ to D3. Undo recalls A1 while the incident stays active.](media/dispatch-preview.gif)

*Concept animation of a dispatch and recall. The game renders the city in 3D.*

## Run it

You need a C++17 compiler, `make`, and an internet connection (the browser loads Three.js from a CDN). These steps were tried on macOS.

```sh
./run.sh
```

It builds the engine and serves the game page from the same server. Use `PORT=9000 ./run.sh` for another port.

Open <http://localhost:8080/>. Press Ctrl+C to stop.

`run.sh` passes any extra options to the server.

| Option | Meaning |
| --- | --- |
| `--port=8080` | Port to listen on. The server only accepts connections from this computer. |
| `--interval=0` | The game asks for disasters itself. Without this option the server also creates one every 15 seconds. |
| `--web=../web` | Serves the game page from the same address. |

To play without the C++ engine (a JavaScript stand-in takes its place), run `python3 -m http.server 8123 --directory web` from the repository root and open <http://localhost:8123/>.

To run the tests: `cd engine && make test`.

## One call from District 3

1. An earthquake hits **D3**. The disaster sensor alerts the hospital, fire station, police, and city display.
2. You press **D3**. A card shows what the call needs, for example police, an ambulance and a fire truck with heavy tools. You pick the units and give them that equipment.
3. **Send** turns on when the team matches. If you change your mind, **Undo** recalls the last team while it is still on its way. A **severe** call asks for an extra vehicle and a medical kit.
4. A flood hits another district. Switch the evacuation plan from **Nearest First** to **Most Critical First** or **Largest Group First** as priorities change.

## How the design patterns fit

| Pattern | Role in the engine | Player-visible effect |
| --- | --- | --- |
| **Factory Method** | Each rescue garage overrides `createUnit()` to build an ambulance, fire truck, or police unit. | Choose a unit type in the garage. |
| **Decorator** | Equipment wraps a unit and adds its own capability and description (`capabilities` in the server's unit data). | Combine oxygen, heavy tools, and medical kits. |
| **Singleton** | `EmergencyCenter` owns the shared roster and incidents. | HQ and the dispatch panel refer to the same units. |
| **Command** | `DispatchCommand` records an assignment. `OrderManager` tracks successful orders and reverses the latest one when possible. | Dispatch a vehicle or recall it with Undo. |
| **Strategy** | The evacuation context delegates prioritization to the selected plan: closest to HQ, least time left, or most people. | Switch playbook cards as the crisis changes. |
| **Observer** | The sensor notifies subscribed departments and the event stream. | One incident updates the map, alerts, and event log. |

## Engine and browser

The C++ engine owns units, incidents, dispatch history, and evacuation policy. The HTML, CSS, and JavaScript client sends player actions over HTTP and listens for updates through Server-Sent Events. Three.js draws the city; the client handles vehicle motion, countdowns, and scoring.

| Location | Responsibility |
| --- | --- |
| [engine/include](engine/include/) | Domain objects and pattern interfaces |
| [engine/src](engine/src/) | Server startup, HTTP routes, and event delivery |
| [web](web/) | City scene, controls, and alerts |

[MIT License](LICENSE)
