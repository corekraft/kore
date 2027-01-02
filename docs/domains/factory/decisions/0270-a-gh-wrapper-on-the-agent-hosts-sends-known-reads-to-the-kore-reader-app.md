---
status: accepted
summary: A gh wrapper on the agent hosts sends only known read calls to the kore-reader App, holds its token in the kernel keyring and never on disk, and its gh-reader-wrapper harness flag has a catalog default of off.
date: 2026-12-12
last-verified: 2026-12-12
---

# A gh wrapper on the agent hosts sends known reads to the kore-reader App

Source: the owner's decision of 2026-12-12.

Extends: [Polling moves to a read-only kore-reader App](0265-polling-moves-to-a-read-only-kore-reader-app.md)

Refined by: [The gh wrapper refuses the watch commands and logs each call](0520-the-gh-wrapper-refuses-the-watch-commands-and-logs-each-call.md). The wrapper refuses `gh run watch` and `gh pr checks --watch` for each login, logs each call, and does not hold a mint that could not start.

## Context

[Polling moves to a read-only kore-reader App](0265-polling-moves-to-a-read-only-kore-reader-app.md)
made the App and its token, and routed no call through it. Every agent shell and
every harness command runs `gh`, and `gh` uses the owner's login. A mint on
kore-agents proved the App works: the token had read permissions only, and its
`rate_limit` showed a limit of its own (5000 of 5000 left while the owner's login
showed 4505).

## Decision

- **One wrapper covers both callers.** The `agents` Ansible role installs a bash
  script as `~/.local/bin/gh`. That directory is first on the `PATH` of an agent
  shell and of each harness unit, so a bare `gh` and the harness's own `gh` calls
  reach the wrapper. It runs the real `gh` through the mise shim. Git's
  credential helper names that shim, so a push stays on the owner's login.
- **Only a known read moves.** The wrapper routes `pr` (`view`, `list`, `diff`,
  `checks`, `status`), `issue` (`view`, `list`, `status`), `run` (`view`, `list`,
  `watch`), `workflow` (`list`, `view`), `release` (`list`, `view`) and `label list`,
  and `gh api` only with the GET method, or a GraphQL query that holds no
  `mutation`. Any other call, any flag it does not know in `gh api`, `--web`, and
  any call it cannot read stay on the current login.
- **Only the two installed repositories move.** A call goes to the reader only
  when `-R`, `GH_REPO`, the endpoint, the GraphQL `owner` and `name` fields, or the
  `origin` of the working directory name `corekraft/kore` or
  `corekraft/undercurrent`.
- **A chosen identity stays.** A call with `GH_TOKEN`, `GITHUB_TOKEN` or an
  enterprise token set is never changed, so the judge, the reviewer and a
  role-token pane keep their identity.
- **The token lives in the kernel keyring.** The wrapper asks
  the token command of the flag change ([add the gh-reader token command behind the gh-reader-wrapper flag](https://github.com/corekraft/kore/pull/5106)) to mint a token and holds it in the user keyring
  (`keyctl`, from the `keyutils` package) with an expiry of 45 minutes, so the next
  call after that mints a new one before GitHub expires the old one at 60 minutes.
  A mint holds a lock first, so many lanes mint once. No token is written to a
  file; the lock file is empty. A failed mint is held for one minute, so lanes do
  not retry at once.
- **A failure never stops a read.** When the token cannot be minted, or `keyctl`
  is missing, the call runs on the current login and the wrapper says on stderr
  what to fix.
- **The flag is off by default.** The catalog default of the harness flag
  `gh-reader-wrapper` is off. The flag is on in the local overlay since
  [turn gh-reader-wrapper on in local](https://github.com/corekraft/kore/pull/5207).
  It is off in each other environment until the owner activates it there after a
  recorded live proof. The flag sets the default that the role renders into
  `~/.config/kore/gh-reader.conf`. With it off the wrapper only runs the real `gh`.
  The environment variable `KORE_GH_READER=on` turns the wrapper on in one shell, so
  one lane can run it before the flag moves.
- **The effect is measured.** The owner reads the remaining limit with
  `gh api rate_limit` before and after the flag turns on, and compares the two
  readings on one lane.

## Consequences

- Converging a host installs the wrapper, `keyutils` and the configuration. The
  repository converges no host; an owner or the loop runs it.
- A running lane needs no restart when its `PATH` has `~/.local/bin` before the
  mise shims, because each call resolves `gh` again and the wrapper reads its
  configuration on each call. A lane or a unit whose `PATH` lacks that directory
  keeps the real `gh` until it restarts.
- The wrapper mints through the token command in the bundle of the main checkout.
  The wrapper, its role and the token command are on main. The catalog default of
  the flag `gh-reader-wrapper` is off, and the local overlay turns it on. A routed
  call that cannot mint falls back to the current login and names the cause.
- An unrecognised read stays on the owner's login. A new route is a change to the
  wrapper's list, with a test.
- Activation in each other environment is a later step. It comes after a recorded
  live proof, where a comparison on one lane shows the reads leave the current
  login's limit.

## Delivery

The change ships as four pull requests. The wrapper script goes first, because
the Ansible delivery installs it.

- [feat(harness): add the gh wrapper that sends known reads to the kore-reader App](https://github.com/corekraft/kore/tree/gh-reader-script):
  the wrapper script and its integration tests.
- [add the gh-reader token command behind the gh-reader-wrapper flag](https://github.com/corekraft/kore/pull/5106):
  the flag `gh-reader-wrapper`, with its catalog default off, and the token command of the flag change. The local overlay turned the flag on in [turn gh-reader-wrapper on in local](https://github.com/corekraft/kore/pull/5207).
- [feat(infra): deliver the gh reader wrapper through the agents role](https://github.com/corekraft/kore/pull/5126):
  it delivers the wrapper to the hosts through the agents role: the role's
  defaults, tasks, template and the file that installs the wrapper. It needs the
  first two pull requests.
- This record and the operations page on role identities, which document the
  reader poll.
