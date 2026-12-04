# potato-eng notes

Friction, bugs and ideas for potato-eng found while building this kit.
One entry per finding: date, what happened, suggested fix.

## 2026-11-17: setup on an existing repo

- `AGENTS.md` and `CLAUDE.md` already existed. Setup says to skip existing files but also
  to fill the tier into `AGENTS.md`, and the scripts read `Tier:` from it. Merged the
  tier and working-method section into the existing file instead. Fix: say "merge the
  Tier line and Working method section into an existing AGENTS.md".
- The repo kept ADRs in `docs/decisions/`; `/decide` and `/prd` hardcode `docs/adr/`.
  Moved the folder. Fix: setup should detect an existing ADR folder and ask.
- `docs/REFERENCES.md` existed in a free-form shape without Path/Mode blocks, so `/vet`
  had nothing to read. Appended blocks. Fix: setup should check for the block shape.
- The scout model only lives in `~/.claude/agents/scout.md`, shared by every repo. A
  per-project model needed a project copy in `.claude/agents/scout.md`. Fix: let
  `models.env` name the scout, or have setup write the project copy.
- `verify.sh` template has no answer for "no tests yet"; this repo skips the test step
  until a root `test` script exists and says SKIPPED.

## 2026-11-18: PRD review rounds

- `prd-review.sh` ends by grepping every `[owner]` line ever written, so answered
  questions from earlier rounds are listed as open. Fix: list only `[owner]` lines from
  the last reviewer round, or skip ones an owner-answers block marks settled.
- The loop only stops on `must: 0`, but an author round always follows the reviewer, so
  a run that hits the round cap ends with musts applied and never re-checked. Fix: end
  with a reviewer round, or report "musts applied, unconfirmed".
- Must counts per round: 5, 1, 1, 1, 2. Each round finds a few new real issues on a
  ~700-line PRD; there is no stopping rule for diminishing returns besides the cap.

## 2026-11-18: first run-tasks.sh run

- A bare `scripts/run-tasks.sh` with no allow list burned eight sessions (four `/task`,
  four `/review`) doing nothing: every `/task` was denied its first edit and ended with
  the card still `todo`, every `/review` found nothing done, and the loop stopped only on
  `MAX_SAME=4`. Fix: stop as soon as a `/task` session ends with the first card still
  `todo` and nothing changed (same `HEAD`, clean tree), and skip `/review` when `/task`
  committed nothing.
- `run-tasks.sh` runs headless, so any command missing from the allow list is denied
  with no prompt and the card stalls silently; the denial shows only in the session's
  prose. Fix: detect a permission denial (e.g. run `claude -p` with
  `--output-format stream-json` and look for denied tool results, or check the exit
  report) and stop with a clear message naming the denied tool and command, so the
  owner adds that one rule. Setup should also write a starting allow list into
  `.claude/settings.json` for the stack's commands.

## 2026-11-19: run-tasks.sh, cards 0.1 to 0.3

- No `rm` on the allow list, so agents could not delete what they made: every lint probe
  (`_tmp.ts`, `_review_probe.ts`, `_probe.ts`) stayed untracked in `src/`, was reported
  by every later session, and one reviewer probed in the system temp folder and asked
  the owner to delete that too. Fixed here: `Bash(rm:*)` allowed, the guard hook blocks
  recursive `rm` (`-r`, `-R`, `-rf`, `-fr`, `--recursive`; `git rm -r` stays allowed),
  and scratch files go in a gitignored `.potato/tmp/`. Fix in potato-eng: setup writes
  the scratch folder, its gitignore line and the rm rule; the guard template includes
  the recursive-rm block.
- Headless sessions are refused edits under `.claude/` even with `Edit` allowed, so no
  card can fix a stale line in a project command; 0.1 deferred `.claude/commands/
  new-feature.md` to 0.9, which would hit the same wall. Fix: `/task` logs such a line
  as "needs owner" instead of deferring it to a later card.
- The `.env` deny rule stopped the builder from proving 0.1's `.env` loading; the
  reviewer proved it in a temp folder outside the repo. Fix: a card whose proof needs
  `.env` names an owner sign-off, or the test uses a throwaway env file in `.potato/tmp/`.
- Stale guide pointers recurred three times (0.1, then 0.3 twice) despite the card rule
  "a card that removes something the guide names fixes those lines". A rule the builder
  keeps missing is mechanical: a verify check that every backticked repo path in
  `AGENTS.md` and `docs/recipes/` exists would catch it. Left for the 0.G retro.
- `/task` set 0.4a `blocked` and left `docs/TASKS.md` uncommitted. Fix: commit the
  blocked status, so the tree is clean when the owner comes to sign.

## 2026-11-20: run-tasks.sh, card 1.2

- The builder's retry on 1.2 stopped `in-progress` because running its own probe,
  `bash .potato/tmp/icon-probe.sh`, was not on the allow list. The working method tells
  agents to put probes in `.potato/tmp/`, but the allow list let them write scripts there,
  not run them. Fixed here with `Bash(bash .potato/tmp/*)`. Fix in potato-eng: setup's
  starting allow list includes running scripts in the scratch folder, next to the scratch
  folder and its gitignore line.
- The 1.2 reviewer's icon probe had to sit at a real path (`packages/ts/_probe/`), since
  the check skips gitignored files and so never sees `.potato/tmp/`. It deleted the probe
  file but not the folder: `rmdir` was not on the allow list, and the empty folder was
  left for the owner. Fixed here with `Bash(rmdir:*)` (empty folders only; recursive `rm`
  stays blocked). Fix in potato-eng: the starting allow list has `rmdir` next to `rm`.

## 2026-11-20: run-tasks.sh, usage limit during card 1.5

- The loop hit the account's usage limit partway into `/task` on 1.5. The session ended
  with the card `in-progress`, the work uncommitted (228 lines across nine new files plus
  a theme token, not yet typechecking), and no log line. The next `run-tasks.sh` run
  would stop at once on "a card is blocked or in-progress", and only the owner can tell a
  limit stop from a real one. Fix: `run-tasks.sh` recognises the usage-limit message in
  the session output (or its exit report), prints that the limit was hit and when it
  resets, and stops without leaving the card `in-progress`. It sets the card back to
  `todo`, and for uncommitted work either logs "partial work left uncommitted, limit hit"
  on the card or stashes it under a named stash, so the owner can decide whether to keep it.

## 2026-11-30: run-tasks.sh, card 2.6a retry

- The builder's retry did all the fixes but stopped `in-progress`, uncommitted, saying it
  could not run `scripts/verify.sh`. Cause, from its transcript: it had `cd`'d into
  `services/api` and the shell stayed there, so every launch missed the allow rules
  (`Bash(bash scripts/*)`, `Bash(scripts/verify.sh)`): `bash ../../scripts/verify.sh` and
  the absolute path do not match the pattern, `cd ../.. && scripts/verify.sh` needs `cd`,
  and its PowerShell try (`Set-Location ...; bash scripts/verify.sh`) has no allow rules at
  all. The `mise run db-up` it needed was refused the same way (`cd ... && mise ...`). The
  owner's session ran verify, closed the card. Fix in potato-eng: `/task` tells the builder
  to run commands from the repo root and never `cd` into a package (use `pnpm --filter` or
  a path argument instead); or the starting allow list adds `Bash(cd:*)` so a
  `cd <root> && <allowed command>` compound passes; and the loop stops with "verify could
  not run" rather than "a card is blocked", since the card was not blocked. Fixed here with
  `Bash(cd:*)` (owner's choice, 2026-11-30); the guard hook still blocks push and
  recursive `rm`.

## 2026-12-03: run-tasks.sh, card 3.2 retry

- Same stop as 2.6a, different shape: the builder finished the retry but never ran the
  plain `bash scripts/verify.sh` from the repo root. Its tries were
  `bash /d/.../scripts/verify.sh`, `bash D:/.../scripts/verify.sh 2>&1 | Select-Object`,
  `Set-Location ...; bash scripts/verify.sh ...` and
  `cd /d/Projects/Apps/qlastakit && bash scripts/verify.sh 2>&1 | tail -15`. The last was
  still refused ("the following part requires approval: cd ... && bash scripts/verify.sh
  2>&1") even with `Bash(cd:*)` allowed. So `Bash(cd:*)` did not fix the compound case. Fix
  in potato-eng: `/task` says to run verify exactly as `bash scripts/verify.sh`, no path,
  no `cd`, no pipe (verify already prints a short summary); the loop could also run verify
  itself after `/task` and hand the result to `/review`. Verify also failed oxfmt on two
  files the builder had edited after its last format; a `pnpm format` step before verify in
  `/task` would save a round.
- Recurred on the 3.6 retry the same day (`../../scripts/verify.sh 2>&1 | tail`,
  `scripts/verify.sh 2>&1 | tail -25`, absolute paths, `Set-Location`). Three of three
  retries (2.6a, 3.2, 3.6) stopped this way, while first runs pass verify. A retry starts by
  running the returned test file from inside the package (`cd services/api`), and the shell
  stays there. The loop's cost: one stop per returned card.
