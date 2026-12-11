---
summary: judge-release-proof lands a release pull request in local
hypothesis: With the flag judge-release-proof on in local, the judge can land a release pull request.
expected-outcome: The release proof passes, and the judge token can remove and add the release label.
measurement: One live run on an open release pull request.
safety-pattern: feature-flagged
date: 2026-12-11
issue: https://github.com/corekraft/kore/issues/4799
outcome: confirmed
---

# Idea 0216: judge-release-proof lands a release

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: judge-release-proof
- Environment: local
- Build: 0e6b95301b1997ab768952ad16d74e23af6a4108
- Wiring: judge-release-proof off; features sha256:2f3a01e035954a874fade34d371abd5260c622bf9b5b4b290228029486b25b12
- Path: judge release-proof on a release pull request, and the label writes with the judge token
- Evidence: release-label-judge on 2026-12-11 on pull request https://github.com/corekraft/kore/pull/4717 head 7e4de8c49636a9c1ebfbb3a0ba9369bf349830fb
- Recorded: 2026-12-11

The release proof passed on the head. The judge token removed the release label and added it again, and the head did not change. The live ruleset of main shows strict false.
