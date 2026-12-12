// Survival City server: starts the HQ with its five starting units, the disaster timer and the HTTP routes.
//   ./survival_server [--port=8080] [--interval=15] [--web=../web] [--host=127.0.0.1] [--allow-origin=https://you.github.io]
// --interval is the seconds between random disasters (0 turns them off).
// --web serves the game page from the same address, so http://localhost:8080/ works on its own.
#include "Routes.h"

#include "../third_party/httplib.h"

#include <atomic>
#include <csignal>
#include <cstdlib>
#include <iostream>
#include <string>
#include <thread>

namespace {
std::atomic<bool> stopping{false};
httplib::Server* running = nullptr;

void onSignal(int) {
    stopping = true;
    if (running) running->stop();
}

std::string option(int argc, char** argv, const std::string& name, const std::string& fallback) {
    const std::string prefix = "--" + name + "=";
    for (int i = 1; i < argc; ++i) {
        std::string argument = argv[i];
        if (argument.rfind(prefix, 0) == 0) return argument.substr(prefix.size());
    }
    return fallback;
}
} // namespace

int main(int argc, char** argv) {
    // Defaults are local-only. A public host sets --host=0.0.0.0 and --allow-origin (Cloud Run gives PORT).
    const char* envPort = std::getenv("PORT");
    const char* envOrigin = std::getenv("ALLOW_ORIGIN");
    int port = std::atoi(option(argc, argv, "port", envPort ? envPort : "8080").c_str());
    std::string host = option(argc, argv, "host", "127.0.0.1");
    std::string allowOrigin = option(argc, argv, "allow-origin", envOrigin ? envOrigin : "");
    int interval = std::atoi(option(argc, argv, "interval", "15").c_str());
    std::string web = option(argc, argv, "web", "");

    Server app;
    // The five starting units from the demo scenario.
    for (const char* type : {"Ambulance", "FireTruck", "Police", "Ambulance", "FireTruck"}) app.addUnit(type, {});

    httplib::Server http;
    registerRoutes(http, app, allowOrigin);
    if (!web.empty() && !http.set_mount_point("/", web)) {
        std::cerr << "Could not serve the web folder: " << web << "\n";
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
        std::cerr << "Could not listen on port " << port << "\n";
        return 1;
    }

    running = &http;
    std::signal(SIGINT, onSignal);
    std::signal(SIGTERM, onSignal);

    // The clock: counts down waiting calls every second and, if asked, raises a disaster every `interval` seconds.
    std::thread timer([&] {
        for (int tenths = 1; !stopping; ++tenths) {
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
            if (tenths % 10 == 0) app.center.tick();
            if (interval > 0 && tenths % (interval * 10) == 0) app.simulate();
        }
    });

    std::cout << "Survival City server on http://" << host << ":" << port << "/"
              << (interval > 0 ? ", a disaster every " + std::to_string(interval) + " s" : ", timer off") << std::endl;
    bool ok = http.listen_after_bind();
    stopping = true;
    timer.join();
    if (!ok) {
        std::cerr << "The server stopped unexpectedly\n";
        return 1;
    }
    return 0;
}
