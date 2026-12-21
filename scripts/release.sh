#!/usr/bin/env bash
# Publish the existing .xdc matching package.json as a GitHub release with
# generated notes and a v<version> tag targeting HEAD (unless the tag exists).
# Requires an authenticated gh CLI and the build's commit pushed to GitHub.
# Run directly or with npm run release; this script does not rebuild.
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v gh >/dev/null 2>&1; then
  echo "GitHub CLI (gh) is required to publish a release." >&2
  exit 1
fi

version=$(node -p "require('./package.json').version")
archive="dist/cchess-xdc-${version}.xdc"
if [[ ! -f "$archive" ]]; then
  echo "Built archive not found: $archive. Run npm run build first." >&2
  exit 1
fi

commit=$(git rev-parse --verify HEAD)
tag="v${version}"
gh release create "$tag" "$archive" \
  --target "$commit" \
  --title "$tag" \
  --generate-notes
