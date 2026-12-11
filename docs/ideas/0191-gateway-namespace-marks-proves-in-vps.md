---
summary: One live run on kore-vps proves that the Gateway namespace gets its Helm ownership marks before the configuration is reconciled
hypothesis: With gateway-namespace-marks on, kore platform up applies the Helm ownership marks to the Gateway namespace on kore-vps, and the platform converges without a Helm ownership refusal
expected-outcome: The Gateway namespace carries the Helm ownership labels and annotations, the Gateway chart installs without an ownership refusal, and kore platform up exits 0
measurement: One kore platform up --environment vps run from a pushed commit with only gateway-namespace-marks on, then kubectl --context kore-vps get namespace for the Gateway namespace, then kore platform status --environment vps --json
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/4074
outcome: confirmed
---

# Idea 0191: gateway-namespace-marks proves in vps

The flag `gateway-namespace-marks` gates the `ensureGatewayNamespace` step of `platformUp` for a non-local provider. With the flag off, `platformUp` does not call the step, and the order is the same as on main. With the flag on, the call comes before `reconcileConfigurations`, under the same field manager. Local does not use the flag.

The flag is off in the vps and managed-example overlays. It needs a live proof on kore-vps before it turns on.

## Steps

1. `kore platform up --environment vps`, on a proof branch with only `gateway-namespace-marks` on. It exits 0.
2. `kubectl --context kore-vps get namespace` for the Gateway namespace. It prints the Helm ownership labels and annotations.
3. `kore platform status --environment vps --json`. The Gateway rows report `ready`. It exits 0.

Fail: step 1 exits non-zero, or step 2 shows no Helm ownership marks.

## Safety

`feature-flagged`. The flag turns on only after a live-run outcome for `gateway-namespace-marks` in vps is on record. Then the flag is activated.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: gateway-namespace-marks
- Environment: vps
- Build: ee10222bc7a2f32b755dd5aac8c0fba262a85c74
- Wiring: gateway-namespace-marks on; features sha256:ffdfa69aa7931affd4c34c255467be603bae2246f7b86da31b40c24f8161f3d5
- Path: ensureGatewayNamespace before reconcileConfigurations in platformUp for the vps provider
- Evidence: kore platform up exit 0 on 2026-12-09 from proof commit 6fbed3c18 on main 302c4d224, then kore platform status --environment vps --json exit 0 on 2026-12-09 from proof commit ee10222bc on main 92fc6833e, with in-cluster-ca, k3s-packaged-addons-off and host-published-ports as prerequisites
- Recorded: 2026-12-09

The kore-system namespace holds the Gateway and carries managed-by Helm with release name kore-platform-config and release namespace kore-system. The Gateway kore-gateway is Programmed. Status read 63 ready, 25 gated-off and 0 degraded, exit 0, with kore-gateway-api and crd-ownership ready.
