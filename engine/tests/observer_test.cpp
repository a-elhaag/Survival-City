#include "DisasterSensor.h"
#include "EventStreamObserver.h"

#include <cassert>
#include <chrono>
#include <future>
#include <memory>

using namespace std;

int main()
{
    DisasterSensor sensor;
    auto hospital = make_shared<Hospital>();
    auto fireStation = make_shared<FireStation>();
    auto police = make_shared<PoliceStation>();
    auto eventStream = make_shared<EventStreamObserver>();

    sensor.attach(hospital);
    sensor.attach(fireStation);
    sensor.attach(police);
    sensor.attach(eventStream);
    sensor.attach(hospital);

    const Disaster earthquake{
        DisasterType::Earthquake,
        "D3",
        "Earthquake in D3"};
    sensor.detectDisaster(earthquake);

    assert(hospital->notifications().size() == 1);
    assert(fireStation->notifications().size() == 1);
    assert(police->notifications().size() == 1);

    const auto firstBatch = eventStream->waitForEventsAfter(
        0,
        chrono::milliseconds(0));
    assert(firstBatch.size() == 1);
    assert(firstBatch.front().sequence == 1);
    assert(firstBatch.front().disaster.description == earthquake.description);

    assert(sensor.detach(fireStation));
    assert(!sensor.detach(fireStation));
    assert(sensor.isAttached(hospital) && !sensor.isAttached(fireStation));

    const Disaster fire{
        DisasterType::Fire,
        "D5",
        "Fire in D5"};
    sensor.detectDisaster(fire);

    assert(hospital->notifications().size() == 2);
    assert(fireStation->notifications().size() == 1);
    assert(police->notifications().size() == 2);

    const auto secondBatch = eventStream->eventsAfter(1);
    assert(secondBatch.size() == 1);
    assert(secondBatch.front().sequence == 2);
    assert(secondBatch.front().disaster.type == DisasterType::Fire);

    const Disaster randomDisaster = sensor.detectRandomDisaster();
    assert(randomDisaster.district.size() == 2);
    assert(randomDisaster.district[0] == 'D');
    assert(randomDisaster.district[1] >= '1' && randomDisaster.district[1] <= '6');
    assert(!hospital->notifications().back().description.empty());

    auto waitingBatch = async(launch::async, [eventStream] {
        return eventStream->waitForEventsAfter(
            3,
            chrono::milliseconds(500));
    });
    const Disaster flood{
        DisasterType::Flood,
        "D2",
        "Flood in D2"};
    sensor.detectDisaster(flood);

    const auto arrivedBatch = waitingBatch.get();
    assert(arrivedBatch.size() == 1);
    assert(arrivedBatch.front().sequence == 4);
    assert(arrivedBatch.front().disaster.type == DisasterType::Flood);
}
