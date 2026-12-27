---
summary: Prove the second publish of the agent-runtime image on kore-nonprod
hypothesis: With agent-runtime-images on again in kore-nonprod, a push to main publishes the agent-runtime image
expected-outcome: The publish run after the second turn-on publishes a signed agent-runtime image that the signature check accepts
measurement: Read the first publish run after the second turn-on and the signature check of its image
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9147
outcome: confirmed
---

# Idea 0354: Prove the second publish of the agent-runtime image on kore-nonprod

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: agent-runtime-images
- Environment: nonprod
- Evidence: https://github.com/corekraft/kore/issues/8424#issuecomment-8060355390
- Recorded: 2026-12-25

The owner waived the live run before the second turn-on, for this one publish in nonprod. Not run: a run with the published image on kore-nonprod.
