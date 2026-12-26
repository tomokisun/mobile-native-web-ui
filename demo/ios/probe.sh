#!/usr/bin/env bash
# Temporary: repeats the restoration test, which used to pass only the first time.
cd "$(dirname "$0")"
ONLY="StateTests/testLIF02_backgroundAndForegroundReachWeb StateTests/testLIF03_returnsToSameScreenAfterProcessDeath" REPEAT=5 ./run-tests.sh
