#!/usr/bin/env bash
# Temporary: repeats the tests that pass alone and fail in the full run.
cd "$(dirname "$0")"
ONLY="StateTests/testLIF02_backgroundAndForegroundReachWeb StateTests/testLIF03_returnsToSameScreenAfterProcessDeath WebViewLifetimeTests/testWVW03_hibernatedScreenKeepsScrollAndInput" REPEAT=5 ./run-tests.sh
