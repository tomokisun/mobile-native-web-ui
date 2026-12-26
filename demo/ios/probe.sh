#!/usr/bin/env bash
# Temporary: finds out why the simulator gives an app its saved scene back only once.
cd "$(dirname "$0")"
ONLY="StateTests/testLIF03_returnsToSameScreenAfterProcessDeath" REPEAT=3 ./run-tests.sh; STATUS=$?
UDID=$(xcrun simctl list devices booted -j | python3 -c 'import json,sys; print(next(x["udid"] for v in json.load(sys.stdin)["devices"].values() for x in v))')
DATA=$(xcrun simctl get_app_container "$UDID" com.example.mnwui.MNWUIDemo data)
find "$DATA/Library/Saved Application State" "$DATA/Library/SplashBoard" -maxdepth 3 -exec ls -ldT {} + | cut -c1-200
xcrun simctl spawn "$UDID" log show --last 12m --info --debug --style compact \
  --predicate '(process == "MNWUIDemo" OR process == "SpringBoard") AND (eventMessage CONTAINS[c] "restor" OR eventMessage CONTAINS[c] "savedState" OR eventMessage CONTAINS[c] "saved application state" OR eventMessage BEGINSWITH "demo: scene")' \
  | cut -c1-330 | tail -150
exit $STATUS
