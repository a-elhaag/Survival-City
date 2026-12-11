#pragma once

#include "DisasterSensor.h"

#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <mutex>
#include <vector>

struct StreamEvent
{
    std::uint64_t sequence;
    Disaster disaster;
};

class EventStreamObserver final : public DisasterObserver
{
public:
    void update(const Disaster& disaster) override
    {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            events_.push_back(StreamEvent{nextSequence_++, disaster});
        }
        eventsChanged_.notify_all();
    }

    std::vector<StreamEvent> eventsAfter(std::uint64_t sequence) const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return eventsAfterLocked(sequence);
    }

    std::vector<StreamEvent> waitForEventsAfter(
        std::uint64_t sequence,
        std::chrono::milliseconds timeout)
    {
        std::unique_lock<std::mutex> lock(mutex_);
        eventsChanged_.wait_for(lock, timeout, [this, sequence] {
            return !eventsAfterLocked(sequence).empty();
        });
        return eventsAfterLocked(sequence);
    }

private:
    std::vector<StreamEvent> eventsAfterLocked(std::uint64_t sequence) const
    {
        std::vector<StreamEvent> result;
        for (const auto& event : events_)
        {
            if (event.sequence > sequence)
            {
                result.push_back(event);
            }
        }
        return result;
    }

    mutable std::mutex mutex_;
    std::condition_variable eventsChanged_;
    std::vector<StreamEvent> events_;
    std::uint64_t nextSequence_ = 1;
};