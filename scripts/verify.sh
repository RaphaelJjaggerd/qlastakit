#!/usr/bin/env bash
# Project verification for qlastakit: typecheck, lint, tests, contract drift.
# Calls the root pnpm scripts, so tooling swaps change what `pnpm lint` runs, not this.
#   - exits non-zero on any failure
#   - full output goes to Logs/, only errors and a one-line summary print
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p Logs

command -v pnpm >/dev/null || { echo "verify: pnpm not found (mise install)"; exit 1; }
[ -d node_modules ] || { echo "verify: no node_modules, run pnpm install"; exit 1; }

run() {
  local name=$1; shift
  if "$@" > "Logs/$name.log" 2>&1; then
    echo "$name: ok"
  else
    echo "$name: FAILED (Logs/$name.log)"
    grep -iE 'error|fail' "Logs/$name.log" | grep -v ELIFECYCLE | head -40 || tail -20 "Logs/$name.log"
    exit 1
  fi
}

run typecheck pnpm typecheck
run lint      pnpm lint

# Card 2.1a: every scripts/check-<name>.mjs ban has fixtures in scripts/fixtures/<name>/
# (a banned* and an allowed* file) that the check runs against itself. A new check without
# them fails here, so a ban cannot ship unproved. This loop is the only inline check.
for check in scripts/check-*.mjs; do
  name=${check#scripts/check-}; name=${name%.mjs}
  dir=scripts/fixtures/$name
  if ! ls "$dir"/banned* >/dev/null 2>&1 || ! ls "$dir"/allowed* >/dev/null 2>&1; then
    echo "fixtures: FAILED, $check has no banned and allowed fixtures in $dir/"
    exit 1
  fi
done
echo "fixtures: every check has its fixtures"

# PRD 3.5: one icon set. Tabler only; any other icon dependency fails.
node scripts/check-icons.mjs || exit 1

# Card 2.4c: no axios or zustand in the web app.
node scripts/check-web-deps.mjs || exit 1

# PRD 2.5 / 3.5: token purity. No hardcoded color, shadow or surface in components
# or the web app; they come from theme.css tokens.
node scripts/check-tokens.mjs || exit 1

# Card 1.8: committed guides and config must not point at paths or URLs that moved.
node scripts/check-stale-refs.mjs || exit 1

# Card 2.1a: visible text in the web app is a message key, never a literal.
node scripts/check-i18n.mjs || exit 1

# Card 2.7: every product table has an organization_id (PRD 2.3, 3.1).
node scripts/check-org-id.mjs || exit 1

# Card 3.0a: every env key the API schema or web app reads is listed in .env.example.
node scripts/check-env-example.mjs || exit 1

# No tests exist yet; the Phase 0 test-harness card adds a root "test" script.
if grep -qE '"test"[[:space:]]*:' package.json; then
  run test pnpm test
else
  echo "test: SKIPPED (no root test script yet)"
fi

# Golden rule 4: routes changed means the contract must be regenerated.
# Regenerate and fail if that changed anything under contracts/.
before=$({ git diff -- contracts; git status --porcelain -- contracts; } 2>/dev/null | git hash-object --stdin)
run contract pnpm contract
after=$({ git diff -- contracts; git status --porcelain -- contracts; } 2>/dev/null | git hash-object --stdin)
if [ "$before" != "$after" ]; then
  echo "contract: FAILED, contracts/ was stale. It is regenerated now; review and commit it."
  exit 1
fi
echo "contract: up to date"

echo "verify: all passed"
