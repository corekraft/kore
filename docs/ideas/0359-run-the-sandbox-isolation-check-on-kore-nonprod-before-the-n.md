---
summary: Run the sandbox isolation check on kore-nonprod before the next image publish
hypothesis: The sandbox isolation run passes on kore-nonprod with image 15e77756a144
expected-outcome: The run record reads REQUIRED: PASS
measurement: the recorded run on kore-nonprod reads REQUIRED: PASS
safety-pattern: feature-flagged
date: 2026-12-26
issue: https://github.com/corekraft/kore/issues/9266
outcome: confirmed
---

# Idea 0359: Run the sandbox isolation check on kore-nonprod before the next image publish

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: agent-runtime-images
- Environment: nonprod
- Run: agent-runtime-isolation-nonprod-2026-12-26
- Build: da666d251222ad4412f29fbdac6996ca5655c8f8
- Wiring: agent-runtime-images off; features sha256:ce717405236239de0a4efa021a84aa392c71d3b32edef8b8bdaa0c4d8c1b4ba7
- Path: apps/agent-runtime
- Evidence: run record in the linked comment https://github.com/corekraft/kore/issues/9266#issuecomment-8084003929
- Recorded: 2026-12-26

The sandbox isolation run passed on kore-nonprod with image 15e77756a144. This is the condition that apps/agent-runtime/README.md and ticket "fix(agent-runtime): harden the terminal relay before the image is published or runs outside the trial" (https://github.com/corekraft/kore/issues/8424) set for the next image publish. The run does not test the switch itself. No chart lock is recorded: the run used the charts of commit 9f37ed6b4, and no release holds them. The commit that this record names as its source is the commit at the time of writing; the run used commit 9f37ed6b4 and the image 15e77756a144. One required row had no control on kore-nonprod; its proof is the run on kore-local. The run record is in the linked comment.
