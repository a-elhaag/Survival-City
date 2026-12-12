#pragma once

#include "EmergencyCenter.h"

#include <array>
#include <cstddef>
#include <exception>
#include <iostream>
#include <memory>
#include <mutex>
#include <random>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

// DisasterType lives in EmergencyCenter.h, so the sensor and the HQ share one definition.

inline std::string toString(DisasterType type)
{
    switch (type)
    {
    case DisasterType::Earthquake:
        return "Earthquake";
    case DisasterType::Fire:
        return "Fire";
    case DisasterType::Flood:
        return "Flood";
    }

    throw std::invalid_argument("Unknown disaster type");
}

struct Disaster
{
    DisasterType type;
    std::string district;
    std::string description;
};

class DisasterObserver
{
public:
    virtual ~DisasterObserver() = default;
    virtual void update(const Disaster& disaster) = 0;
};

class DisasterSensor
{
public:
    void attach(const std::shared_ptr<DisasterObserver>& observer)
    {
        if (!observer)
        {
            throw std::invalid_argument("Cannot attach a null observer");
        }

        std::lock_guard<std::mutex> lock(observersMutex_);
        for (const auto& attached : observers_)
        {
            if (attached == observer)
            {
                return;
            }
        }
        observers_.push_back(observer);
    }

    bool detach(const std::shared_ptr<DisasterObserver>& observer)
    {
        std::lock_guard<std::mutex> lock(observersMutex_);
        for (auto it = observers_.begin(); it != observers_.end(); ++it)
        {
            if (*it == observer)
            {
                observers_.erase(it);
                return true;
            }
        }
        return false;
    }

    bool isAttached(const std::shared_ptr<DisasterObserver>& observer)
    {
        std::lock_guard<std::mutex> lock(observersMutex_);
        for (const auto& attached : observers_)
        {
            if (attached == observer)
            {
                return true;
            }
        }
        return false;
    }

    void detectDisaster(const Disaster& disaster)
    {
        notify(disaster);
    }

    Disaster detectRandomDisaster()
    {
        static const std::array<DisasterType, 3> types = {
            DisasterType::Earthquake,
            DisasterType::Fire,
            DisasterType::Flood};
        static const std::array<const char*, 6> districts = {
            "D1", "D2", "D3", "D4", "D5", "D6"};

        Disaster disaster{DisasterType::Earthquake, "", ""};
        {
            std::lock_guard<std::mutex> lock(randomMutex_);
            std::uniform_int_distribution<std::size_t> typeIndex(0, types.size() - 1);
            std::uniform_int_distribution<std::size_t> districtIndex(0, districts.size() - 1);
            disaster.type = types[typeIndex(randomGenerator_)];
            disaster.district = districts[districtIndex(randomGenerator_)];
        }

        disaster.description = toString(disaster.type) + " in " + disaster.district;
        notify(disaster);
        return disaster;
    }

private:
    void notify(const Disaster& disaster)
    {
        std::vector<std::shared_ptr<DisasterObserver>> observers;
        {
            std::lock_guard<std::mutex> lock(observersMutex_);
            observers = observers_;
        }

        for (const auto& observer : observers)
        {
            // One failing listener must not keep the others from hearing about the disaster.
            try
            {
                observer->update(disaster);
            }
            catch (const std::exception& error)
            {
                std::cerr << "A disaster listener failed: " << error.what() << "\n";
            }
        }
    }

    std::mutex observersMutex_;
    std::vector<std::shared_ptr<DisasterObserver>> observers_;
    std::mutex randomMutex_;
    std::mt19937 randomGenerator_{std::random_device{}()};
};

class DepartmentObserver : public DisasterObserver
{
public:
    explicit DepartmentObserver(std::string department)
        : department_(std::move(department))
    {
    }

    void update(const Disaster& disaster) override
    {
        std::lock_guard<std::mutex> lock(mutex_);
        notifications_.push_back(disaster);
    }

    // What this department does about a disaster, in the words shown to the player.
    virtual std::string reaction(const Disaster& disaster, int people) const = 0;

    const std::string& department() const
    {
        return department_;
    }

    std::vector<Disaster> notifications() const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return notifications_;
    }

private:
    std::string department_;
    mutable std::mutex mutex_;
    std::vector<Disaster> notifications_;
};

class Hospital final : public DepartmentObserver
{
public:
    Hospital()
        : DepartmentObserver("Hospital")
    {
    }

    std::string reaction(const Disaster&, int people) const override
    {
        return "preparing beds for " + std::to_string(people) + " people";
    }
};

class FireStation final : public DepartmentObserver
{
public:
    FireStation()
        : DepartmentObserver("Fire Station")
    {
    }

    std::string reaction(const Disaster& disaster, int) const override
    {
        return disaster.type == DisasterType::Earthquake ? "heavy rescue crews ready" : "trucks on standby";
    }
};

// Named PoliceStation because Police is already the unit type in UnitFactory.h.
class PoliceStation final : public DepartmentObserver
{
public:
    PoliceStation()
        : DepartmentObserver("Police")
    {
    }

    std::string reaction(const Disaster& disaster, int) const override
    {
        return "securing " + disaster.district;
    }
};
