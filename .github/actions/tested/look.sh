#!/usr/bin/env bash
# On pull requests HEAD is the merge and HEAD^1 is main.
set -euo pipefail
read -ra paths <<< "${PATHS//$'\n'/ }"
for path in "${paths[@]}"; do
  [ "$(git ls-files -- "$path" | head -c1)" ] || { echo "::error::no files match $path"; exit 1; }
done
paths+=(':(exclude,glob)**/*.md')

# Prints the run that recorded the pass. Forks do not count. Without an answer the job runs.
passed() {
  gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$1&per_page=100" --jq \
    '[.artifacts[] | select(.expired | not) | .workflow_run | select(.head_repository_id == .repository_id) | .id] | first // empty' || true
}

# One failure may be a test that fails now and then, so main is red after two in a row.
main_is_green() {
  local workflow=${GITHUB_WORKFLOW_REF%%@*}
  [ "$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/${workflow##*/}/runs?branch=main&event=push&status=completed&per_page=20" --jq \
    '[.workflow_runs[].conclusion | select(. != "cancelled" and . != "skipped")] | .[:2] | any(. == "success")')" = true ]
}

skip() {
  run=false
  echo "Skipped $NAME: $1" | tee -a "$GITHUB_STEP_SUMMARY"
}

key="tested-$NAME-$(git ls-files -s -- "${paths[@]}" | sha256sum | cut -c1-40)"
change=
if [ "$GITHUB_EVENT_NAME" = pull_request ]; then
  git rev-parse -q --verify HEAD^2 > /dev/null || git fetch -q --depth=2 origin "$GITHUB_SHA"
  # The patch without line numbers. Patches do not show what is in binary files.
  change=$({
    git diff HEAD^1 HEAD -- "${paths[@]}" | git patch-id --verbatim | cut -d' ' -f1
    git diff --numstat -z --no-renames HEAD^1 HEAD -- "${paths[@]}" | { grep -z '^-' || true; } | cut -z -f3 | xargs -0r git ls-files -s --
  })
  change=${change:+tested-$NAME-change-$(sha256sum <<< "$change" | cut -c1-40)}
fi

run=true
# A run someone starts by hand, a release or a second attempt always tests.
if [[ $GITHUB_EVENT_NAME == push || $GITHUB_EVENT_NAME == pull_request ]] && [ "$GITHUB_RUN_ATTEMPT" = 1 ]; then
  url=$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs
  if id=$(passed "$key") && [ "$id" ]; then
    skip "the same files passed in $url/$id"
  elif [ "$GITHUB_EVENT_NAME" = pull_request ]; then
    read -ra only <<< "$PULL_REQUEST_PATHS"
    if [ -z "$change" ]; then
      skip "nothing it depends on changed"
    elif [ "$PULL_REQUEST_PATHS" ] && git diff --quiet HEAD^1 HEAD -- "${only[@]}"; then
      skip "main tests it, because nothing changed in $PULL_REQUEST_PATHS"
    elif id=$(passed "$change") && [ "$id" ]; then
      if main_is_green; then
        skip "the same change passed in $url/$id, and main tests it together with the rest"
      else
        echo "The same change passed in $url/$id, but main failed twice in a row, so $NAME runs."
      fi
    fi
  fi
fi
printf 'key=%s\nchange=%s\nrun=%s\n' "$key" "$change" "$run" >> "$GITHUB_OUTPUT"
echo "$key $change run=$run"
