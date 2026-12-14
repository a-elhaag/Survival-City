# Build with: make            (server)     make test      (all pattern tests)
CXX      ?= c++
CXXFLAGS ?= -std=c++17 -O1 -Wall -Wextra -pthread
# The code says "using namespace std", so Clang must not ask for "std::move".
CXXFLAGS += -Wno-unqualified-std-cast-call
# The library lets only 5 connections wait by default; a burst of requests would be reset.
INCLUDES  = -Iinclude -DCPPHTTPLIB_LISTEN_BACKLOG=128
ifeq ($(OS),Windows_NT)
LDLIBS   += -lws2_32
endif
TESTS     = $(patsubst tests/%.cpp,build/%,$(wildcard tests/*.cpp))

all: build/survival_server

build/survival_server: src/main.cpp src/routes.cpp $(wildcard include/*.h) third_party/httplib.h
	@mkdir -p build
	$(CXX) $(CXXFLAGS) $(INCLUDES) src/main.cpp src/routes.cpp -o $@ $(LDLIBS)

build/%: tests/%.cpp $(wildcard include/*.h)
	@mkdir -p build
	$(CXX) $(CXXFLAGS) $(INCLUDES) $< -o $@

test: $(TESTS)
	@for t in $(TESTS); do ./$$t && echo "ok  $$t" || { echo "FAIL $$t"; exit 1; }; done

clean:
	rm -rf build

.PHONY: all test clean
