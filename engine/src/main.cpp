// Survival City server: starts the HQ with its five starting units, the disaster timer and the HTTP routes.
//   ./survival_server [--port=8080] [--interval=15] [--web=../web] [--host=127.0.0.1] [--allow-origin=https://you.github.io]
// --interval is the seconds between random disasters (0 turns them off).
// --web serves the game page from the same address, so http://localhost:8080/ works on its own.
#include "../third_party/httplib.h"

#include "Routes.h"

#include <atomic>
#include <csignal>
#include <cstdlib>
#include <iostream>
#include <string>
#include <thread>

using namespace std;

namespace {
atomic<bool> stopping{false};
httplib::Server* running = nullptr;

void onSignal(int) {
    stopping = true;
    if (running) running->stop();
}

string option(int argc, char** argv, const string& name, const string& fallback) {
    const string prefix = "--" + name + "=";
    for (int i = 1; i < argc; ++i) {
        string argument = argv[i];
        if (argument.rfind(prefix, 0) == 0) return argument.substr(prefix.size());
    }
    return fallback;
}
} // namespace

int main(int argc, char** argv) {
    // Defaults are local-only. A public host sets --host=0.0.0.0 and --allow-origin (Cloud Run gives PORT).
    const char* envPort = getenv("PORT");
    const char* envOrigin = getenv("ALLOW_ORIGIN");
    int port = atoi(option(argc, argv, "port", envPort ? envPort : "8080").c_str());
    string host = option(argc, argv, "host", "127.0.0.1");
    string allowOrigin = option(argc, argv, "allow-origin", envOrigin ? envOrigin : "");
    int interval = atoi(option(argc, argv, "interval", "15").c_str());
    string web = option(argc, argv, "web", "");

    Server app;
    // The five starting units from the demo scenario.
    for (const char* type : {"Ambulance", "FireTruck", "Police", "Ambulance", "FireTruck"}) app.addUnit(type, {});

    httplib::Server http;
    registerRoutes(http, app, allowOrigin);
    if (!web.empty() && !http.set_mount_point("/", web)) {
        cerr << "Could not serve the web folder: " << web << "\n";
        return 1;
    }

    // The library's default lets a second server share the port; each would hold its own game.
    http.set_socket_options([](socket_t sock) {
        int yes = 1;
#ifdef _WIN32
        const int option = SO_EXCLUSIVEADDRUSE;
#else
        const int option = SO_REUSEADDR; // allows a quick restart, not a second listener
#endif
        setsockopt(sock, SOL_SOCKET, option, reinterpret_cast<const char*>(&yes), sizeof(yes));
    });
    if (!http.bind_to_port(host, port)) { // 127.0.0.1 by default: nobody else on the network can reach it
        cerr << "Could not listen on port " << port << "\n";
        return 1;
    }

    running = &http;
    signal(SIGINT, onSignal);
    signal(SIGTERM, onSignal);

    // The clock: counts down waiting calls every second and, if asked, raises a disaster every `interval` seconds.
    thread timer([&] {
        for (int tenths = 1; !stopping; ++tenths) {
            this_thread::sleep_for(chrono::milliseconds(100));
            if (tenths % 10 == 0) app.center.tick();
            if (interval > 0 && tenths % (interval * 10) == 0) app.simulate();
        }
    });

    cout << "Survival City server on http://" << host << ":" << port << "/"
              << (interval > 0 ? ", a disaster every " + to_string(interval) + " s" : ", timer off") << endl;
    bool ok = http.listen_after_bind();
    stopping = true;
    timer.join();
    if (!ok) {
        cerr << "The server stopped unexpectedly\n";
        return 1;
    }
    return 0;
}
