---
summary: Turn the switch flag-activate-measurement on in local, after a run in a fixture repository
hypothesis: With the switch on in local, harness flag activate turns a declared flag on with no outcome, so its measurement can start
expected-outcome: A declared flag turns on in local by the tool, and a flag that is not declared changes no file
measurement: The run of tools/harness/integration/flag-measure-local.spec.ts in a fixture repository
safety-pattern: feature-flagged
date: 2026-12-28
issue: https://github.com/corekraft/kore/issues/9601
outcome: confirmed
---

# Idea 0362: flag-activate-measurement turns a harness flag on in local to measure it

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: flag-activate-measurement
- Environment: local
- Build: 4d9ad973a514a322a4f6aa0f187f62a45025ec1e
- Wiring: flag-activate-measurement off; features sha256:621a6daefb2abc31e907754994721e905bac6033d9241c91b32f1abcd608effc
- Path: harness flag activate in the fixture repository of tools/harness/integration/flag-measure-local.spec.ts
- Evidence: Run of tools/harness/integration/flag-measure-local.spec.ts at commit 1973d61e4 on 2026-12-28 at 07:28Z: 1 file, 4 tests, all pass
- Recorded: 2026-12-28

The run uses a fixture repository. A declared flag turns on in local by the tool with the switch on. The run shows that a flag the manifest does not declare changes no file, and that vps refuses.
