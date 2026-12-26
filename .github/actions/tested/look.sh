#!/usr/bin/env bash
set -euo pipefail
read -ra paths <<< "${PATHS//$'\n'/ }"
for path in "${paths[@]}"; do
  [ "$(git ls-files -- "$path" | head -c1)" ] || { echo "::error::no files match $path"; exit 1; }
done
hash=$(git ls-files -s -- "${paths[@]}" .github/actions/tested ':(exclude,glob)**/*.md' | sha256sum | cut -c1-40)
key="tested-$NAME-$hash"
run=true
# A run someone starts by hand, a release or a second attempt always tests.
if [[ $GITHUB_EVENT_NAME == push || $GITHUB_EVENT_NAME == pull_request ]] && [ "$GITHUB_RUN_ATTEMPT" = 1 ]; then
  # Forks do not count. Without an answer the job runs.
  passed=$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$key&per_page=100" --jq \
    '[.artifacts[] | select(.expired | not) | .workflow_run | select(.head_repository_id == .repository_id) | .id] | first // empty') || passed=
  if [ "$passed" ]; then
    run=false
    echo "Skipped $NAME: the same files passed in $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$passed" | tee -a "$GITHUB_STEP_SUMMARY"
  fi
fi
if [ "$run" = true ] && [ "$GITHUB_EVENT_NAME" = pull_request ] && [ "${PULL_REQUEST_PATHS:-}" ]; then
  read -ra paths <<< "$PULL_REQUEST_PATHS"
  if git diff --quiet HEAD^1 HEAD -- "${paths[@]}"; then
    run=false
    echo "Skipped $NAME: main tests it, because nothing changed in $PULL_REQUEST_PATHS" | tee -a "$GITHUB_STEP_SUMMARY"
  fi
fi
printf 'key=%s\nrun=%s\n' "$key" "$run" >> "$GITHUB_OUTPUT"
echo "$key run=$run"
