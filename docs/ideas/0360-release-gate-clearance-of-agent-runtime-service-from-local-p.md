---
summary: The release gate decides the clearance of agent-runtime-service from the local proof of idea 0359
hypothesis: The release gate can decide the clearance of agent-runtime-service from the local proof of idea 0359
expected-outcome: The idea records the decision of the release gate. A clearance turns no flag on by itself
measurement: Read the Outcome section of this idea and the local proof of idea 0359 that it uses
safety-pattern: feature-flagged
date: 2026-12-25
parent: https://github.com/corekraft/kore/issues/8474
issue: https://github.com/corekraft/kore/issues/9209
outcome: confirmed
---

# Idea 0360: Release gate clearance of agent-runtime-service from local proof

## Outcome

- Result: confirmed
- Kind: verification
- Source: release-gate-clearance
- Flag: agent-runtime-service
- Environment: local
- Evidence: release gate verdict of 2026-12-25 on issue 9208: yes, for commit 085de56dc only, on the local proof of idea 0359 and a second local run of the candidate chart
- Recorded: 2026-12-25

The release gate said yes for commit 085de56dc only. Condition: the activation changes only the flag. Any other change of the chart or the values needs a new verdict.

Two verdicts before it were inconclusive. Evidence freshness then asked for a new run, because the run of idea 0359 had the old chart and the four sandbox flags on.

Second local run, on 2026-12-25, of the chart of 085de56dc with the values in the form of kore-nonprod: the service was ready with 0 restarts and the pinned image, readiness over HTTPS returned UP, a call with no token and a call with an unknown token got 401, plain HTTP was refused, and the four sandbox flags were off (read from the cluster API, not inside the pod). Evidence freshness took this run in place of the first one.

Not shown: any agent sandbox, the effect of each sandbox flag on the token paths, and the sign-in issuer, signature policy and network of kore-nonprod.
