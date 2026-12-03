# Standards

Read by `/review`, not by `/task`. The implementer has the most context
pressure; the reviewer has a diff and nothing else, so judgement lives here.

Two rules decide what goes in this file:

- A **mechanical** rule (a banned API, a naming pattern, a file location, a
  required parameter) does not belong here. It becomes a check in
  `scripts/verify.sh` (lint rule, analyzer, grep, test). The phase gate does
  that conversion.
- A **judgement call** (consistency with surrounding code, whether an
  abstraction earns its place) belongs here, one line each, with an example
  if the line alone is ambiguous.

## Project standards

<!-- Added by the phase gate from repeated review findings. One line each. -->

- A log line, comment or test header claims only what the code does and the test proves
  (0.4b logged error mappings that never fired; 0.5 said "through the running app" for a
  fake-host test).
- A test name says what it asserts; a test that only sets up state for the next one is named
  for that and asserts the setup worked.
- After moving or renaming a path, URL, env var or script, sweep the whole committed tree
  for the old name before closing, not just the lines a reviewer cites.
- A lint or verify ban is proved with a probe for every form the repo really uses (extension,
  alias, relative path), not one (0.4b: `../../db` was banned, `../../db.ts` was not).
- A card that reuses a reference file diffs it against the reference before closing and logs
  every difference with its reason (1.2 and 1.10 were each returned for unlogged differences).
- A runtime criterion that says "renders" exercises everything that mounts on interaction
  (1.3: the page loaded, the dropdown crashed on open).
- A test reaches its asserted result only through the path its name claims (1.5: effects had
  already run before the layout assertion; 1.6: a title test that passed through `i18n.t`, not
  the route's `head()`, and a presence check named "shows only message-file text").
- A control that exists to do something (retry, submit, close) has a test that uses it and
  sees the effect; rendering it proves nothing (1.6: "Try again" cleared boundary state and
  did not retry).
- "From memory", "using only the recipe", "through the running app" and similar claims in a
  log say so only if that is how it was done (0.5, 0.6, 1.7: a recipe run that was not run
  from the recipe alone).
- Core and features never import a vendor's types or SDK (auth, email, payments, storage).
  Only that vendor's adapter does. A vendor type outside its adapter is a review [must].
- A new test is shown red against the state before its step (the code or lock it proves
  removed, or the old code) and green after, and the log names both runs. A test that was
  never seen red proves nothing (1.5, 1.6, 2.6a, 2.10's Vite wiring test).
- A cap, limit or "does not send" test asserts the effect (the email, the 429), not the
  counter row that bookkeeps it (1.6, 2.4c, 2.5 twice).
- A library call cites the current docs page fetched. If only the installed sources were
  read, the log or comment says "installed sources, not the docs" and nothing says "read
  <date>" (2.4a, 2.4c, 2.6a, 2.6b). That fallback does not meet a PRD §3.5 row that says
  "proven by the task log citing the current docs used": a card named in such a row (3.5,
  AI SDK) needs the fetched page, with its URL in the log, or it is `blocked` until the
  owner amends the PRD.
- A card whose done criterion is a runtime run is not closed `done` unless the log names
  that run and its result; otherwise it is `blocked` (2.8a, 2.8b, 2.6b, and again 3.0b and
  3.5 after this line existed).
- A test's input is a value the real system produces: a web test opens only a URL or body
  an API test asserts exactly, and a fixture the code reads (an error code, a header, an
  event) is copied from the installed source or a captured response, never guessed
  (1.6's title test, 3.1a's `evil.test`, 3.7's `invalid_token` where Better Auth sends
  `INVALID_TOKEN`).

## Smell baseline

Applies even when the list above is empty. Every item is a judgement call,
labelled "possible", never a hard violation. A project standard above wins
where they disagree.

- **Speculative generality**: a parameter, hook, interface or abstraction
  for a need the card did not have. Delete it; inline until a real need shows.
- **Duplicated code**: the same shape in two places in the diff. Extract once.
- **Mysterious name**: a name that does not say what the thing does or holds.
  Rename; if no honest name comes, the design is murky.
- **Shotgun surgery**: one logical change scattered across many files. Gather
  what changes together.
- **Middle man**: a class that mostly delegates. Cut it.
- **Primitive obsession**: a string or int standing in for a domain concept
  that deserves its own small type.
