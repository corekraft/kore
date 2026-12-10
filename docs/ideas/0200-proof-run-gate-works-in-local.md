---
summary: proof-run-gate works in local
hypothesis: With proof-run-gate on in local, harness flag activate refuses a flag whose only record under the shared Run name failed, and accepts the same flag once its record carries a new Run name.
expected-outcome: flag activate refuses the confirmed record and names the failed flag, then accepts the record under a new Run name.
measurement: Replay in a throwaway clone with no cluster: two records under one Run name, one confirmed and one refuted, then a record under a new Run name; read the exit code and output of each flag activate run.
safety-pattern: feature-flagged
date: 2026-12-10
issue: 4290
outcome: confirmed
---

# Idea 0200: proof-run-gate works in local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: proof-run-gate
- Environment: local
- Build: c85e674e1e1d9ef038524242813fcf11f0fafe72
- Wiring: proof-run-gate off; features sha256:3e9f1b3c6658c3e9394e955d7fa86b541da0a61d2c75fac8b0c3250e97d25d9d
- Path: tools/harness/src/flag/run-gate.ts
- Evidence: https://github.com/corekraft/kore/issues/4290#issuecomment-7575216749
- Recorded: 2026-12-10

A replay on kore-agents with no cluster, at commit c85e674e1, in a throwaway clone. With the gate off, flag activate took the confirmed test record. With the gate on and one refuted record under the same run name, it refused and named worktree-dependency-store. With a confirmed record under a new run name, it accepted. The three test records and the gate being on were injected in the clone only.
