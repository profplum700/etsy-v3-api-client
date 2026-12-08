#!/usr/bin/env bash
# Merge gate: the only route by which an agent merges a pull request here.
# Squash-merges through the REST API, pinned to the head commit it checked,
# and only if:
#   - it runs from a clean checkout of the base branch's current head (as
#     GitHub reports it), so a PR cannot loosen the gate that judges it
#   - the PR is open, not a draft, targets the base branch and is mergeable
#   - every check run on its head succeeded or was skipped (advisory checks
#     below are listed but not counted) and the required checks ran
#   - no commit status on its head is failing or pending
#   - no reviewer's latest review still requests changes
#   - every review thread is answered: resolved, or replied to
# Never use `gh pr merge`; it bypasses this check.
#
#   scripts/gated-merge.sh <pr-number> [--dry-run] [--sha <head-sha>]
set -euo pipefail

# --- Settings for this repository ------------------------------------------
repo="profplum700/etsy-v3-api-client"
base="master"
required_checks=(test shared-agent-rules)
advisory_checks=(CodeRabbit)
# ----------------------------------------------------------------------------

usage="usage: scripts/gated-merge.sh <pr-number> [--dry-run] [--sha <head-sha>]"
pr="" dry_run="" want_sha=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) dry_run=1; shift ;;
    --sha) [ "$#" -ge 2 ] || { echo "$usage" >&2; exit 2; }; want_sha="$2"; shift 2 ;;
    -h|--help) echo "$usage"; exit 0 ;;
    *) [ -z "$pr" ] || { echo "$usage" >&2; exit 2; }; pr="$1"; shift ;;
  esac
done
case "$pr" in ''|*[!0-9]*) echo "$usage" >&2; exit 2 ;; esac
case "$want_sha" in '') ;; *[!0-9a-f]*) echo "$usage" >&2; exit 2 ;; esac
if [ -n "$want_sha" ] && [ "${#want_sha}" -lt 7 ]; then echo "$usage" >&2; exit 2; fi

refuse() { echo "REFUSED: PR #$pr $1" >&2; exit 1; }

# 1. This gate is the one on the base branch, unedited.
root="$(git rev-parse --show-toplevel)"
cd "$root"
base_sha="$(gh api "repos/$repo/commits/$base" --jq .sha)"
[[ "$base_sha" =~ ^[0-9a-f]{40}$ ]] || refuse "was not checked: could not read $base's head from GitHub."
if [ -n "$(git status --porcelain --untracked-files=all)" ] || git ls-files -v | grep -qE '^([a-z]|S) '; then
  refuse "was not checked: this checkout has local changes. Run the gate from a clean checkout of $base."
fi
if [ "$(git rev-parse HEAD)" != "$base_sha" ]; then
  echo "REFUSED: this checkout is not at $base's head (${base_sha:0:7}). Run the gate from there:" >&2
  echo "  git fetch origin $base && git worktree add --detach ../gate origin/$base && (cd ../gate && scripts/gated-merge.sh $pr ...)" >&2
  exit 1
fi

# 2. The pull request itself.
read -r state draft base_ref base_repo mergeable sha < <(gh api "repos/$repo/pulls/$pr" \
  --jq '"\(.state) \(.draft) \(.base.ref) \(.base.repo.full_name) \(.mergeable) \(.head.sha)"')
[ "$state" = "open" ] || refuse "is $state, not open."
[ "$draft" = "false" ] || refuse "is a draft; mark it ready for review first."
[ "$base_ref" = "$base" ] && [ "$base_repo" = "$repo" ] || refuse "targets $base_repo:$base_ref, not $repo:$base."
[ "$mergeable" != "null" ] || refuse "is still being checked for conflicts by GitHub; run again in a minute."
[ "$mergeable" = "true" ] || refuse "has a merge conflict with $base."
if [ -n "$want_sha" ] && [[ "$sha" != "$want_sha"* ]]; then
  refuse "head is ${sha:0:7}, not ${want_sha:0:7}: it moved."
fi

# 3. Checks on that exact head. --paginate reads every page; any failed read stops the script (set -e).
runs="$(gh api --paginate "repos/$repo/commits/$sha/check-runs?per_page=100" \
  --jq '.check_runs[] | "\(.name)\t\(.status)/\(.conclusion)"')"
for r in ${required_checks[@]+"${required_checks[@]}"}; do
  printf '%s\n' "$runs" | cut -f1 | grep -qxF -- "$r" || refuse "has no '$r' check on ${sha:0:7} yet."
done
while IFS=$'\t' read -r name result; do
  [ -n "$name" ] || continue
  for a in ${advisory_checks[@]+"${advisory_checks[@]}"}; do [ "$name" != "$a" ] || continue 2; done
  case "$result" in
    completed/success|completed/skipped) ;;
    *) refuse "check '$name' on ${sha:0:7} is $result, not success." ;;
  esac
done <<< "$runs"
read -r status_state status_count < <(gh api "repos/$repo/commits/$sha/status" --jq '"\(.state) \(.total_count)"')
if [ "$status_count" != "0" ] && [ "$status_state" != "success" ]; then
  refuse "has commit status '$status_state' on ${sha:0:7}, not success."
fi

# 4. Reviews: the latest decisive review of each reviewer.
blocking="$(gh api --paginate "repos/$repo/pulls/$pr/reviews?per_page=100" \
  --jq '.[] | select(.state == "APPROVED" or .state == "CHANGES_REQUESTED" or .state == "DISMISSED") | "\(.user.login)\t\(.state)"' \
  | awk -F'\t' '{ last[$1] = $2 } END { for (u in last) if (last[u] == "CHANGES_REQUESTED") print u }')"
[ -z "$blocking" ] || refuse "still has changes requested by $(printf '%s' "$blocking" | paste -sd, -)."

# 5. Review threads: each one resolved or replied to. REST has no thread
# resolution, so GraphQL is the source; only a Claude Code session, whose
# proxy refuses GraphQL, reads its own review-thread route instead.
# shellcheck disable=SC2016 # $owner and the rest are GraphQL variables, not shell ones.
unanswered_query='query($owner: String!, $name: String!, $number: Int!, $endCursor: String) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    reviewThreads(first: 100, after: $endCursor) {
      nodes { isResolved comments { totalCount } }
      pageInfo { hasNextPage endCursor } } } } }'
if out="$(gh api graphql --paginate -f query="$unanswered_query" -F owner="${repo%%/*}" -F name="${repo#*/}" -F number="$pr" \
    --jq '.data.repository.pullRequest.reviewThreads.nodes[] | select((.isResolved | not) and .comments.totalCount < 2) | "x"' 2>&1)"; then
  unanswered="$(printf '%s' "$out" | grep -c x || true)"
elif printf '%s' "$out" | grep -qF 'GitHub GraphQL is not available from Claude Code sessions'; then
  out="$(gh api "repos/$repo/pulls/$pr/ccr/review_threads" \
    --jq '(if type == "array" then .[] else . end) | select((.resolved | not) and (.comment_ids | length) < 2) | "x"')" \
    || refuse "was not checked: could not read its review threads."
  unanswered="$(printf '%s' "$out" | grep -c x || true)"
else
  printf '%s\n' "$out" >&2
  refuse "was not checked: could not read its review threads."
fi
[ "$unanswered" = "0" ] || refuse "has $unanswered review thread(s) with no reply that are not resolved; answer each (fix it, or reply why not)."

echo "PR #$pr at ${sha:0:7}: every gate passed."
if [ -n "$dry_run" ]; then
  echo "Dry run: would squash-merge #$pr pinned to $sha."
  exit 0
fi
# GitHub refuses the merge if the head has moved since it was checked.
gh api --method PUT "repos/$repo/pulls/$pr/merge" -f merge_method=squash -f sha="$sha" \
  --jq '"Merged #'"$pr"' as \(.sha)"'
