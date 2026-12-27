---
summary: Prove platform-vps-remote-refusal on vps
hypothesis: With platform-vps-remote-refusal on in vps, kore platform up --environment vps without --on-host exits 1 and refuses the remote run, as the pull request feat(platform): the vps host layer refuses without --on-host, whatever the host check returns describes
expected-outcome: kore platform up --environment vps exits with code 1 and prints the remote refusal
measurement: The exit code and the printed refusal of one live kore platform up --environment vps run on a proof overlay with the flag on in the working tree only, read against the outcome record on main
safety-pattern: feature-flagged
date: 2026-12-22
issue: https://github.com/corekraft/kore/issues/8210
outcome: confirmed
---

# Idea 0349: Prove platform-vps-remote-refusal on vps

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-vps-remote-refusal
- Environment: vps
- Lock: release
- Charts: opa-authorizer=0.0.0-4d894147a1e2@sha256:552ce35f11815cead9d8da21050c61bbbfb8e69789007b8b8900a56ed3da6b3f; kore-postgresql-api=0.0.0-49d611298310@sha256:7cd1fe08a68fcffb1bf619a9e62d16854ed1531140d02586a8ffbe177d8d5e9f; kore-policy-templates=0.0.0-b8f4944fd4f4@sha256:004a864043849aef1951fc17981388fc92902cfd736c1669423bba0e03de7135; kore-policy-constraints=0.0.0-9bb266494d21@sha256:8d27236f584640ce20b312ec46557b43dc1efdd4fa63fb512585c2c84ac146c6; kore-policy-sync=0.0.0-cf56817cc907@sha256:b8c98380b383dcee179ae3ad2f029bdf42ecab2350dae4bf8ed6bb5b8ea2cf3b; kore-hostname-ownership-templates=0.0.0-79cb2fc23564@sha256:d01b45c278b7e0aca8013c381d172414c5ec07a973963441271a63c2933f43fc; kore-hostname-ownership=0.0.0-27e7f1b7989c@sha256:2e385470530dea876cc811570ddb31e3146995b797707fd86c000f7d5c689973; kore-external-gateway-admission-templates=0.0.0-864938116958@sha256:3771c93cb8580094d45f8c48e77535090e35446584c91db044f06bf7a8e92904; kore-external-gateway-admission=0.0.0-739aca8e3148@sha256:846bdfb05b552647cfbeeb7869dadf58cc03d163369db6c8b4966f6750caada4; kore-workload-defaults-templates=0.0.0-6a3f5060d29c@sha256:635c291c2d75b096548cc714c5df299986671f4e1d1ba0c8dc4b395ee09019f3; kore-workload-defaults=0.0.0-fc8bd5a642e7@sha256:37a0292217c29b551c3c691b69bdca180e87fc835fa2af97bec3bc9ea8d34a48; kore-pvc-ownership-templates=0.0.0-822ec68844d2@sha256:3a3fd7c03b5a854310b2888ee4fde3bdbbbfa4f5727aa271318e840061d0bf43; kore-pvc-ownership=0.0.0-490ab9e8dbd1@sha256:9f2df360209cef807a1944c98c463158cdfb59726a71b5fff0795ca0a539e8c3; kore-local-tls=0.0.0-fb2e4a2d9546@sha256:1146951cf224db80c9268222a586c354b86c3a23c0ea6b3557fcfd4fc4819f60; kore-platform-config=0.0.0-0a3418bd9fec@sha256:2920db856f7277345fed2e001941ebc17591c9f5c4a0669a66acc4402ee53dd5
- Build: 6238364d24a7d013768ebea69fac58e6c55b8976
- Wiring: platform-vps-remote-refusal on; features sha256:8d8e7f05737b63db850c5e51a4e059157ba70ac483542d0fa4814ad16afd7970
- Path: tools/kore/src/platform/preflight-host-remote.ts
- Evidence: kore platform up --environment vps on main 232fe282 plus a local commit that turns the flag on, v0.83.0 lock files, 2026-12-22T00:42Z
- Recorded: 2026-12-22

exit 1, stopped before any change: the vps host layer has no remote check, Ansible target kore-vps expired; run platform up --on-host
