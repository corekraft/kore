---
summary: Guard and feedback hooks go through a resident server instead of a cold bundle start
hypothesis: With hook-server on, the guard and feedback hooks are answered by a resident server per bundle, removing the bundle start-up cost from every tool call
expected-outcome: Hook CPU per guard call falls and guard verdicts are unchanged, a blocked call still exits 2
measurement: harness flow hooks CPU per minute, cold bundle against served, at the same agent count
safety-pattern: feature-flagged
date: 2026-11-30
issue: 2354
parent: #2156
outcome: confirmed
---

# Idea 0101: hook-server: serve the guard and feedback hooks from one resident process

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: hook-server
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2354#issuecomment-7267258332
- Recorded: 2026-11-30

The owner waived the throwaway-copy rehearsal and asked for hook-server on in local now; the launcher routing (PR #2641) and the server (PR #2464, #2556) are merged, and the flag-off hooks are unchanged
