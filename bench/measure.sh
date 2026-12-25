#!/bin/bash
# Measures the built variants on the running device: measure.sh <ios|android> <udid or -> <shard>
set -euo pipefail
cd "$(dirname "$0")/.."
python3 bench/run.py "$1" "$2" out bench/experiment.json "out/$1-shard-$3.json"
python3 bench/compare.py "$(jq -r '.variants[0].name' bench/experiment.json)" - "out/$1-shard-$3.json"
