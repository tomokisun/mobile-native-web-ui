#!/usr/bin/env bash
# Temporary: repeats the tests that pass alone and fail in the full run.
cd "$(dirname "$0")"
ONLY="StateTests WebViewLifetimeTests/testWVW03_hibernatedScreenKeepsScrollAndInput" REPEAT=4 ./run-tests.sh
