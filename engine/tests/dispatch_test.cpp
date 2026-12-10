#include "../include/Command.h"
#include <atomic>
#include <cassert>
#include <thread>

int main() {
    auto a = std::make_shared<DispatchAssignment>();
    auto b = std::make_shared<DispatchAssignment>();
    OrderManager orders;
    auto send = [&](auto unit, const char* incident) {
        return orders.issue(std::make_unique<DispatchCommand>(unit, incident));
    };
    assert(!orders.undoLast());
    assert(send(a, "I3") && send(b, "I5"));
    assert(!send(a, "I6"));
    assert(orders.undoLast() && !b->currentIncident() && a->currentIncident() == "I3");
    assert(orders.undoLast() && !a->currentIncident());
    assert(!orders.undoLast());
    assert(send(b, "I5") && send(a, "I3"));
    assert(!a->finish("I4") && a->finish("I3"));
    DispatchCommand later(a, "I3");
    assert(later.execute());
    assert(!orders.undoLast() && a->currentIncident() == "I3");
    assert(b->currentIncident() == "I5" && orders.undoLast());
    assert(later.undo());
    std::atomic<int> accepted{0};
    auto race = [&] { if (send(a, "I7")) ++accepted; };
    std::thread first(race), second(race);
    first.join();
    second.join();
    assert(accepted == 1 && orders.undoLast() && !orders.undoLast());
}
