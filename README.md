# Survival-City

## Observer pattern

`engine/include/DisasterSensor.h` defines `DisasterObserver`, `DisasterSensor`, and the
`Hospital`, `FireStation`, and `Police` observers. Register observers with shared
ownership, then send either a specific or randomly generated disaster:

```cpp
#include "DisasterSensor.h"
#include "EventStreamObserver.h"

#include <chrono>
#include <memory>

DisasterSensor sensor;
auto hospital = std::make_shared<Hospital>();
auto fireStation = std::make_shared<FireStation>();
auto police = std::make_shared<Police>();
auto eventStream = std::make_shared<EventStreamObserver>();

sensor.attach(hospital);
sensor.attach(fireStation);
sensor.attach(police);
sensor.attach(eventStream);
sensor.detectRandomDisaster();

const auto events = eventStream->waitForEventsAfter(
    0,
    std::chrono::milliseconds(0));
```

Observers receive `update(const Disaster&)`. `detach()` removes a listener, and the sensor
copies its listener list before notifying so callbacks do not run while its registration lock
is held. `EventStreamObserver` stores sequenced events and can wait for events after a
client's last received sequence, ready for the server's SSE route.

Run the focused tests from the project root with:

```powershell
g++ -std=c++17 -Wall -Wextra -Wpedantic -I engine/include engine/tests/observer_test.cpp -o observer_test.exe
.\observer_test.exe
```