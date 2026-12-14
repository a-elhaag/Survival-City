#!/bin/sh
# Builds the C++ engine and runs it together with the game page. Ctrl+C stops it.
#   ./run.sh             http://localhost:8080/
#   PORT=9000 ./run.sh   another port
set -e
cd "$(dirname "$0")/engine"
make
port="${PORT:-8080}"
echo "Open http://localhost:$port/"
exec ./build/survival_server --port="$port" --interval=0 --web=../web "$@"
