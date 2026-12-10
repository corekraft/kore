---
summary: The signer guard refuses an on: value it cannot read whole, behind workflow-permissions-unreadable-on
hypothesis: With workflow-permissions-unreadable-on on, the signer guard refuses every on: value it cannot read whole, and still passes the real workflows
expected-outcome: The guard on the real .github/workflows exits 0 with the flag on, and refuses each wrapped-list fixture with exit 1
measurement: Run harness hook workflow-permissions --strict with the flag on in a scratch overlay: exit 0 on the real .github/workflows, exit 1 on each wrapped-list fixture
safety-pattern: feature-flagged
date: 2026-12-10
issue: 3232
outcome: confirmed
---

# Idea 0205: The signer guard refuses an on: value it cannot read whole, behind workflow-permissions-unreadable-on

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: workflow-permissions-unreadable-on
- Environment: local
- Build: 18089744c91fc03159fdaed6538b7ffd7219cfc1
- Wiring: workflow-permissions-unreadable-on on; features sha256:4179338439a0870ad23b350fdd3d062e4d34286e28738e2b367de9b1204d4cb2
- Path: tools/harness/src/hook/workflow-permissions.ts
- Evidence: https://github.com/corekraft/kore/issues/3232#issuecomment-7587537704
- Recorded: 2026-12-10

With the flag on, the guard exits 0 on the real .github/workflows and refuses each wrapped-list fixture with exit 1. The tracked overlay stayed off.
