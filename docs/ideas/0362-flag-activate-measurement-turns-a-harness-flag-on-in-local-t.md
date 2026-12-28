---
summary: Turn the switch flag-activate-measurement on in local, after a real run of the command
hypothesis: With the switch on in local, harness flag activate turns a declared flag on with no outcome, so its measurement can start
expected-outcome: A declared flag turns on in local by the tool, and a flag that is not declared changes no file
measurement: A real run of harness flag activate in a worktree, with the diff after each case
safety-pattern: feature-flagged
date: 2026-12-28
issue: 9601
outcome: confirmed
---

# Idea 0362: flag-activate-measurement turns a harness flag on in local to measure it

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: flag-activate-measurement
- Environment: local
- Build: e2773665ea31d117517fb033c75677d3accc54ed
- Wiring: flag-activate-measurement off; features sha256:621a6daefb2abc31e907754994721e905bac6033d9241c91b32f1abcd608effc
- Path: harness flag activate in a real worktree
- Evidence: Real run of harness flag activate in a worktree at commit 7d9272498, 2026-12-28 07:35Z: behind-main-notice turns on in local, exit 0; no-such-flag in local and release-tag-guard in vps exit 1 with an empty git diff --stat. Log: https://github.com/corekraft/kore/pull/9602#issuecomment-8143037355. Also a test, not a run: flag-measure-local.spec.ts passed 4 of 4 at 1973d61e4
- Recorded: 2026-12-28

The tool had set the switch on in local at 7d9272498. The real command turned a declared flag on in local with the proof measurement. It changed no file for a flag that local does not declare, and none for a vps flag with no outcome.
