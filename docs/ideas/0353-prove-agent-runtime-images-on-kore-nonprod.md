---
summary: Prove agent-runtime-images on kore-nonprod
hypothesis: With agent-runtime-images on in kore-nonprod, a push to main publishes the agent-runtime image
expected-outcome: The publish run after the turn-on publishes a signed agent-runtime image that the signature check accepts
measurement: Read the first publish run after the turn-on and the signature check of its image
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9109
outcome: confirmed
---

# Idea 0353: Prove agent-runtime-images on kore-nonprod

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: agent-runtime-images
- Environment: nonprod
- Evidence: https://github.com/corekraft/kore/issues/8424#issuecomment-8052778240
- Recorded: 2026-12-25

The owner waived the live run before the turn-on. Not run: a try from the node, a run with the policy removed, any run with the published image.
