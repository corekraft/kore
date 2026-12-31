---
summary: Turn pr-from-result on in local after the recorded U6 proof
hypothesis: With pr-from-result on in local, two real ticket results open pull requests by the command, and a second run opens none
expected-outcome: Tickets [docs(factory): turn the section 'Not yet a capability' into entries for local-environment](https://github.com/corekraft/kore/issues/7235) and [docs(factory): turn the section 'Not yet a capability' into entries for catalog-engine](https://github.com/corekraft/kore/issues/7227) open pull requests [docs(factory): turn the section 'Not yet a capability' into entries for local-environment](https://github.com/corekraft/kore/pull/9796) and [docs(factory): turn the section 'Not yet a capability' into entries for catalog-engine](https://github.com/corekraft/kore/pull/9797) with one file each; a second run of [docs(factory): turn the section 'Not yet a capability' into entries for local-environment](https://github.com/corekraft/kore/issues/7235) changes nothing
measurement: Two real runs of harness pr from-result on the results of 2026-12-30, and one second run
safety-pattern: feature-flagged
date: 2026-12-30
issue: https://github.com/corekraft/kore/issues/9798
outcome: confirmed
---

# Idea 0364: pr-from-result opens two real ticket results as pull requests in local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: pr-from-result
- Environment: local
- Build: fe17f72571e5cec1a205a0457314ab2442bcdc4d
- Wiring: pr-from-result on; features sha256:5c27675e1500003cf327d81f6e388df4cab5c97ff94fac58048148aee9b1f005
- Path: tools/harness/src/cli/pr-from-result.ts
- Evidence: 2026-12-30 U6: harness pr from-result opened https://github.com/corekraft/kore/pull/9796 for ticket 7235 and https://github.com/corekraft/kore/pull/9797 for ticket 7227 from unedited results; a second run for 7235 changed nothing.
- Recorded: 2026-12-30

With pr-from-result on in local, the two real ticket results opened pull requests [docs(factory): turn the section 'Not yet a capability' into entries for local-environment](https://github.com/corekraft/kore/pull/9796) and [docs(factory): turn the section 'Not yet a capability' into entries for catalog-engine](https://github.com/corekraft/kore/pull/9797) with one file each, and a second run of [docs(factory): turn the section 'Not yet a capability' into entries for local-environment](https://github.com/corekraft/kore/issues/7235) opened no second pull request.
