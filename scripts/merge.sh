#!/usr/bin/env bash
# Another name for this repository's merge gate, kept so older notes still work.
# The gate is scripts/gated-merge.sh; see there.
set -euo pipefail
exec "$(dirname "$0")/gated-merge.sh" "$@"
