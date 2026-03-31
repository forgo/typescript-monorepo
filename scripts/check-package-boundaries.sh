#!/usr/bin/env bash
# Validates that no source file imports across package boundaries via the filesystem.
# Packages must depend on each other through versioned workspace:* dependencies,
# not relative filesystem paths.
#
# Usage:
#   bash scripts/check-package-boundaries.sh          # Check staged files (pre-commit)
#   bash scripts/check-package-boundaries.sh --all    # Check all source files (CI)

set -euo pipefail

VIOLATIONS=0
CHECK_ALL=false

if [[ "${1:-}" == "--all" ]]; then
  CHECK_ALL=true
fi

check_file() {
  local file="$1"

  # Extract the package this file belongs to
  local pkg
  pkg=$(echo "$file" | grep -oE '^orgxyz-[^/]+' || true)
  [[ -z "$pkg" ]] && return

  # Look for relative imports that reference other orgxyz-* directories
  local matches
  matches=$(grep -nE "(from|import|require)\s*\(?\s*['\"]\.\..*\/orgxyz-" "$file" 2>/dev/null || true)

  if [[ -n "$matches" ]]; then
    echo ""
    echo "ERROR: Cross-package filesystem import detected"
    echo "  File: $file"
    echo "  $matches"
    echo ""
    echo "  FIX: Add the target package as a dependency in $pkg/package.json:"
    echo "       \"@orgxyz/<name>\": \"workspace:*\""
    echo "  Then import from the package:"
    echo "       import { ... } from \"@orgxyz/<name>/core\""
    echo ""
    VIOLATIONS=$((VIOLATIONS + 1))
  fi
}

if [[ "$CHECK_ALL" == true ]]; then
  # CI mode: check all source files
  while IFS= read -r file; do
    check_file "$file"
  done < <(find orgxyz-*/src -type f \( -name '*.ts' -o -name '*.tsx' \) 2>/dev/null)
else
  # Pre-commit mode: check only staged files
  for file in $(git diff --cached --name-only --diff-filter=ACM -- '*.ts' '*.tsx' 2>/dev/null); do
    check_file "$file"
  done
fi

if [[ "$VIOLATIONS" -gt 0 ]]; then
  echo "========================================="
  echo "BLOCKED: Found $VIOLATIONS file(s) with cross-package filesystem imports."
  echo ""
  echo "Packages in this monorepo must depend on each other through"
  echo "versioned dependencies in package.json, not relative file paths."
  echo "See errors above for how to fix each violation."
  echo "========================================="
  exit 1
fi
