---
summary: Rehearsal 9 on kore-nonprod ran with platform-dns-fixed-service on and passed twice
hypothesis: With platform-dns-fixed-service on, platform apply converges on kore-nonprod and the pods are Ready.
expected-outcome: Both passes of the platform apply exit 0 and every pod runs or completes.
measurement: Read the run record of rehearsal 9 on kore-nonprod, head 3bfdd74c, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5410
outcome: confirmed
---

# Idea 0242: Prove platform-dns-fixed-service on kore-nonprod with rehearsal 9

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-dns-fixed-service
- Environment: nonprod
- Build: 052cf364863ef072144823b9503abac61646bf1f
- Wiring: platform-dns-fixed-service on; features sha256:50083ca90cf6d34a472e4d169bbc8989208be2979680e40a532ce6f2680dd1ac
- Path: infra/charts/platform-dns/templates/custom-dns.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7665760225
- Recorded: 2026-12-13

Rehearsal 9 on kore-nonprod, head 3bfdd74c8991aacf30ca2cfa34e5c9e04adf2217, with the flag on in the nonprod overlay of the proof branch proof/nonprod-run9 (the nonprod overlay of main still has it off until its activation pull request). The flags that were on are listed in the comment of rehearsal 8 on [Rehearse kore platform up on kore-nonprod from main with every flag off](https://github.com/corekraft/kore/issues/4954#issuecomment-7665462320), which the comment of rehearsal 9 on the same issue repeats as: Flags on as in run 8. Both platform apply passes exited 0 and all pods ran or completed. The cluster was not empty, so this is not a first-install pass. Sign-in was not tried from a browser. Nothing is public.
