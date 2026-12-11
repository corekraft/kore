---
summary: judge-pattern-none works in local
hypothesis: The built none rule matches only fixes when it runs over merged pull requests.
expected-outcome: At least 3 matches, with no match labelled new behaviour and no match undone by a revert.
measurement: A replay of the built rule over at least the last 300 merged pull requests, with a label for each match from a challenger on another model.
safety-pattern: feature-flagged
date: 2026-12-08
parent: #3461
issue: https://github.com/corekraft/kore/issues/3915
outcome: confirmed
---

# Idea 0150: judge-pattern-none works in local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: judge-pattern-none
- Environment: local
- Build: 81beb6e6b39a7b9ac4fa8383417a56036495090b
- Wiring: judge-pattern-none off; features sha256:103bbbb3f511c79a2030a56261f2f1b7c0b614ee08647b20f3fb8b0774dbd660
- Path: harness judge replay-none, which runs the built none rule on each merged pull request
- Evidence: https://github.com/corekraft/kore/issues/3650#issuecomment-7522459828
- Recorded: 2026-12-08

The replay passed at commit b76a64203 over the last 600 merged pull requests. It has four matches, each labelled fix by a Sonnet challenger, and no revert undid one. Three of the four have a Proof that comes from the changed behaviour. The replay runs the rule itself, so the flag stayed off during the run.
