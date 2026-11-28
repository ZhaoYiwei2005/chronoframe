#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$repo_root"

repo="ZhaoYiwei2005/chronoframe"
head="feat/xiawuuu-sync"
title="[P1] Implement multi-window synchronization and viewport integration"

if [ "$(git branch --show-current)" != "$head" ]; then
  printf 'Switch to %s before running this script.\n' "$head" >&2
  exit 1
fi

if ! git diff --quiet || ! git diff --cached --quiet; then
  printf 'Commit or set aside tracked working-tree changes before submitting.\n' >&2
  exit 1
fi

gh auth status
git fetch origin
git push --set-upstream origin "$head"

existing="$(gh pr list --repo "$repo" --head "$head" --state all --limit 100 \
  --json number,state,isCrossRepository \
  --jq '.[] | select(.isCrossRepository == false) | [.number, .state] | @tsv')"

if [ -n "$existing" ]; then
  if [[ "$existing" == *$'\n'* ]]; then
    printf 'Multiple aggregate PR records exist; review them before proceeding.\n' >&2
    exit 1
  fi
  IFS=$'\t' read -r existing_number existing_state <<< "$existing"
  if [ "$existing_state" != OPEN ]; then
    printf 'Aggregate PR #%s is %s; review it before creating another PR.\n' \
      "$existing_number" "$existing_state" >&2
    exit 1
  fi
  gh pr edit "$existing_number" --repo "$repo" --base main \
    --title "$title" --body-file docs/pr/consolidated.md
  pr_url="$(gh pr view "$existing_number" --repo "$repo" --json url --jq '.url')"
else
  pr_url="$(gh pr create --repo "$repo" --base main --head "$head" \
    --title "$title" --body-file docs/pr/consolidated.md)"
fi

printf 'Consolidated PR: %s\n' "$pr_url"

phase_titles=(
  "[P1 / Phase 1] Window launch, popup detection, and recovery"
  "[P1 / Phase 2] Desktop coordinates and overlap ownership"
  "[P1 / Phase 3] Keyboard input, source merging, and cleanup"
  "[P1 / Phase 4] Peer tracking and authoritative snapshots"
  "[P1 / Phase 5] Debug helpers, regression coverage, and integration docs"
  "[P1 / Phase 6] Fixed-step viewport loop and integration contract"
)

remaining=0
for phase in 1 2 3 4 5 6; do
  phase_head="feat/xiawuuu-sync-stage-$phase"
  phase_prs="$(gh pr list --repo "$repo" --head "$phase_head" --state all --limit 100 \
    --json number,headRefOid,state,isCrossRepository \
    --jq '.[] | select(.isCrossRepository == false) | [.number, .headRefOid, .state] | @tsv')"

  while IFS=$'\t' read -r number sha state; do
    [ -n "$number" ] || continue
    if ! git merge-base --is-ancestor "$sha" "$head"; then
      printf 'Left PR #%s unchanged: its head is not included in %s.\n' "$number" "$head" >&2
      remaining=1
      continue
    fi

    gh pr edit "$number" --repo "$repo" \
      --title "${phase_titles[$((phase - 1))]}" \
      --body-file "docs/pr/phase-$phase.md"
    if [ "$state" = OPEN ]; then
      gh pr close "$number" --repo "$repo" \
        --comment "Superseded by $pr_url, which consolidates all six P1 stages."
    fi
  done <<< "$phase_prs"
done

if [ "$remaining" -ne 0 ]; then
  printf 'The consolidated PR is ready; review the unchanged phase PRs above.\n' >&2
  exit 1
fi

printf 'Submission complete: %s\n' "$pr_url"
