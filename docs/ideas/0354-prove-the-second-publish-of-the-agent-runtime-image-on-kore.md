---
summary: Prove the second publish of the agent-runtime image on kore-nonprod
hypothesis: With agent-runtime-images on again in kore-nonprod, a push to main publishes the agent-runtime image
expected-outcome: The publish run after the second turn-on publishes a signed agent-runtime image that the signature check accepts
measurement: Read the first publish run after the second turn-on and the signature check of its image
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9147
---

# Idea 0354: Prove the second publish of the agent-runtime image on kore-nonprod
