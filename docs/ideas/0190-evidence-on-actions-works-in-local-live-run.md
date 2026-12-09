---
summary: evidence-on-actions works in local (live run)
hypothesis: With evidence-on-actions on in local, harness pr evidence on a host starts the evidence workflow on GitHub Actions and writes the same Evidence section and kore/evidence status as a local run, so the host runs no evidence checkout.
expected-outcome: A dispatch of the evidence workflow on an open pull request writes the same Head, Run, Diagram and Proof parts and a kore/evidence success status as the local run with the same arguments.
measurement: Dispatch evidence.yml from main on an open pull request with the arguments of its local run, then compare the Evidence section and the kore/evidence status.
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/4159
outcome: confirmed
---

# Idea 0190: evidence-on-actions works in local (live run)

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: evidence-on-actions
- Environment: local
- Build: c54291f5cc2f0b715acdf2a1b90130bba7478147
- Wiring: evidence-on-actions off; features sha256:6473b850c7f410f3a5f6ebe62d6a5a882b6acae025249a15b5b62d76a5345471
- Path: tools/harness/src/cli/pr-evidence-route.ts
- Evidence: https://github.com/corekraft/kore/actions/runs/48266852213 on https://github.com/corekraft/kore/pull/4158
- Recorded: 2026-12-09

The evidence workflow, dispatched from main with the local run's arguments on drop the history exclude for the squashed guard spec, wrote the same Head, Run, Diagram and Proof parts (the test fails at the merge base, so it proves the change) and a kore/evidence success status from github-actions. Only the sender line and the color codes in the Proof output differ.
