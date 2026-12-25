---
summary: Prove only the start of agent-runtime-service on a local test cluster
hypothesis: With agent-runtime-service on in kore-local, the service of agent-runtime starts on a local test cluster
expected-outcome: The service becomes ready on a local test cluster. This proves only the start of the service
measurement: Read the ready state of the service in a run on a local test cluster
safety-pattern: feature-flagged
date: 2026-12-25
parent: https://github.com/corekraft/kore/issues/8474
issue: https://github.com/corekraft/kore/issues/9208
outcome: confirmed
---

# Idea 0359: Prove agent-runtime-service on kore-local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: agent-runtime-service
- Environment: local
- Build: 7ee6057588eaa6e96b1963b86d694a7ed8ecfc6f
- Wiring: agent-runtime-service on; features sha256:e6d683d5cbe975f5e4be3a898e546af938a3cfed109f2e1051ac12b22bb640f9
- Path: apps/agent-runtime/charts/workload
- Evidence: agent-runtime local run 1 of 2026-12-25
- Recorded: 2026-12-25

Only the start of the service is proved.

Run: agent-runtime local run 1 of 2026-12-25 on a local test cluster. Last run commit 7ee605758 (unpublished, on top of main fb0c4f00e). The first platform up of the run (commit 231fffb90) created the service pod at 18:39Z. The agent-runtime chart and its local values are the same in 7ee605758. After the platform up at 7ee605758 the same pod was ready with 0 restarts (seen 19:39Z and 19:47Z), with image digest sha256:c75bf0a10c6323cdad64bb69d8aeb4d6bff0e38dfbf92a7e10400adc1ef37db3. Its readiness and liveness probes use HTTPS. The chart sets AGENT_RUNTIME_API_ENABLED to false.

Not proved: the golden build failed in the same run, and no agent sandbox was started. Two planned checks (the service answers over HTTPS to a client, and refuses a call with no token) are not part of this record.

The workload chart of the run differs from the chart on branch b2-frozen, which goes to kore-nonprod. On b2-frozen, service.image gives the image name and digest in one value, the two caller token variables are set only when both have a value, and the person client id variable is added when the flag is on.

The test cluster differs from kore-nonprod in its image trust settings and in flags and values that were set by hand for the run (among them golden-path-follow-main and local-up-skip-without-identity). One encrypted file was left out, so the encrypted path is not proven.
