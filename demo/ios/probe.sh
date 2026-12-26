#!/usr/bin/env bash
# Temporary: finds out why a double tap sometimes opens nothing.
cd "$(dirname "$0")"
ONLY=NavigationTests/testNAV16_doubleTapPushesOnce REPEAT=15 ./run-tests.sh
