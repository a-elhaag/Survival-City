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

using namespace std;

// DisasterType lives in EmergencyCenter.h, so the sensor and the HQ share one definition.

inline string toString(DisasterType type)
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

    throw invalid_argument("Unknown disaster type");
}

struct Disaster
{
    DisasterType type;
    string district;
    string description;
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
    void attach(const shared_ptr<DisasterObserver>& observer)
    {
        if (!observer)
        {
            throw invalid_argument("Cannot attach a null observer");
        }

        lock_guard<mutex> lock(observersMutex_);
        for (const auto& attached : observers_)
        {
            if (attached == observer)
            {
                return;
            }
        }
        observers_.push_back(observer);
    }

    bool detach(const shared_ptr<DisasterObserver>& observer)
    {
        lock_guard<mutex> lock(observersMutex_);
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

    bool isAttached(const shared_ptr<DisasterObserver>& observer)
    {
        lock_guard<mutex> lock(observersMutex_);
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
        static const array<DisasterType, 3> types = {
            DisasterType::Earthquake,
            DisasterType::Fire,
            DisasterType::Flood};
        static const array<const char*, 6> districts = {
            "D1", "D2", "D3", "D4", "D5", "D6"};

        Disaster disaster{DisasterType::Earthquake, "", ""};
        {
            lock_guard<mutex> lock(randomMutex_);
            uniform_int_distribution<size_t> typeIndex(0, types.size() - 1);
            uniform_int_distribution<size_t> districtIndex(0, districts.size() - 1);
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
        vector<shared_ptr<DisasterObserver>> observers;
        {
            lock_guard<mutex> lock(observersMutex_);
            observers = observers_;
        }

        for (const auto& observer : observers)
        {
            // One failing listener must not keep the others from hearing about the disaster.
            try
            {
                observer->update(disaster);
            }
            catch (const exception& error)
            {
                cerr << "A disaster listener failed: " << error.what() << "\n";
            }
        }
    }

    mutex observersMutex_;
    vector<shared_ptr<DisasterObserver>> observers_;
    mutex randomMutex_;
    mt19937 randomGenerator_{random_device{}()};
};

class DepartmentObserver : public DisasterObserver
{
public:
    explicit DepartmentObserver(string department)
        : department_(move(department))
    {
    }

    void update(const Disaster& disaster) override
    {
        lock_guard<mutex> lock(mutex_);
        notifications_.push_back(disaster);
    }

    // What this department does about a disaster, in the words shown to the player.
    virtual string reaction(const Disaster& disaster, int people) const = 0;

    const string& department() const
    {
        return department_;
    }

    vector<Disaster> notifications() const
    {
        lock_guard<mutex> lock(mutex_);
        return notifications_;
    }

private:
    string department_;
    mutable mutex mutex_;
    vector<Disaster> notifications_;
};

class Hospital final : public DepartmentObserver
{
public:
    Hospital()
        : DepartmentObserver("Hospital")
    {
    }

    string reaction(const Disaster&, int people) const override
    {
        return "preparing beds for " + to_string(people) + " people";
    }
};

class FireStation final : public DepartmentObserver
{
public:
    FireStation()
        : DepartmentObserver("Fire Station")
    {
    }

    string reaction(const Disaster& disaster, int) const override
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

    string reaction(const Disaster& disaster, int) const override
    {
        return "securing " + disaster.district;
    }
};
