---
summary: One live run on kore-vps proves that the Gateway namespace gets its Helm ownership marks before the configuration is reconciled
hypothesis: With gateway-namespace-marks on, kore platform up applies the Helm ownership marks to the Gateway namespace on kore-vps, and the platform converges without a Helm ownership refusal
expected-outcome: The Gateway namespace carries the Helm ownership labels and annotations, the Gateway chart installs without an ownership refusal, and kore platform up exits 0
measurement: One kore platform up --environment vps run from a pushed commit with only gateway-namespace-marks on, then kubectl --context kore-vps get namespace for the Gateway namespace, then kore platform status --environment vps --json
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/4074
---

# Idea 0187: gateway-namespace-marks proves in vps

The flag `gateway-namespace-marks` gates the `ensureGatewayNamespace` step of `platformUp` for a non-local provider. With the flag off, `platformUp` does not call the step, and the order is the same as on main. With the flag on, the call comes before `reconcileConfigurations`, under the same field manager. Local does not use the flag.

The flag is off in the vps and managed-example overlays. It needs a live proof on kore-vps before it turns on.

## Steps

1. `kore platform up --environment vps`, on a proof branch with only `gateway-namespace-marks` on. It exits 0.
2. `kubectl --context kore-vps get namespace` for the Gateway namespace. It prints the Helm ownership labels and annotations.
3. `kore platform status --environment vps --json`. The Gateway rows report `ready`. It exits 0.

Fail: step 1 exits non-zero, or step 2 shows no Helm ownership marks.

## Safety

`feature-flagged`. The flag turns on only after a live-run outcome for `gateway-namespace-marks` in vps is on record. Then the flag is activated.
