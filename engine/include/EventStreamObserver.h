#pragma once

#include "DisasterSensor.h"

#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <mutex>
#include <vector>

using namespace std;

struct StreamEvent
{
    uint64_t sequence;
    Disaster disaster;
};

class EventStreamObserver final : public DisasterObserver
{
public:
    void update(const Disaster& disaster) override
    {
        {
            lock_guard<mutex> lock(mutex_);
            events_.push_back(StreamEvent{nextSequence_++, disaster});
        }
        eventsChanged_.notify_all();
    }

    vector<StreamEvent> eventsAfter(uint64_t sequence) const
    {
        lock_guard<mutex> lock(mutex_);
        return eventsAfterLocked(sequence);
    }

    vector<StreamEvent> waitForEventsAfter(
        uint64_t sequence,
        chrono::milliseconds timeout)
    {
        unique_lock<mutex> lock(mutex_);
        eventsChanged_.wait_for(lock, timeout, [this, sequence] {
            return !eventsAfterLocked(sequence).empty();
        });
        return eventsAfterLocked(sequence);
    }

private:
    vector<StreamEvent> eventsAfterLocked(uint64_t sequence) const
    {
        vector<StreamEvent> result;
        for (const auto& event : events_)
        {
            if (event.sequence > sequence)
            {
                result.push_back(event);
            }
        }
        return result;
    }

    mutable mutex mutex_;
    condition_variable eventsChanged_;
    vector<StreamEvent> events_;
    uint64_t nextSequence_ = 1;
};