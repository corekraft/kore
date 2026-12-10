---
summary: The Organization and Service APIs install on kore-vps and the kore-platform-apis row reports ready
hypothesis: With platform-organization-service-apis on, kore platform up installs the Organization and Service APIs on kore-vps, and the kore-platform-apis row reports ready.
expected-outcome: Both CRDs exist, kore status stops reporting gated-off, and the kore-platform-apis row reports ready.
measurement: From the Mac, in order: kore status --environment vps --json; kubectl --context kore-vps get crd organizations.platform.kore.dev services.platform.kore.dev; kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>; kubectl --context kore-vps get crd organizations.platform.kore.dev services.platform.kore.dev; kore status --environment vps --json; kore platform status --environment vps --json. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4030
outcome: confirmed
---

# Idea 0182: Prove platform-organization-service-apis on kore-vps

The Organization and Service APIs come from the `kore-platform-apis` chart, `infra/charts/platform-apis`. Its catalog entry is in the `configuration` phase, after Crossplane and `kore-crossplane-functions`, and it owns the two CRDs `organizations.platform.kore.dev` and `services.platform.kore.dev`. The flag is off in `infra/environments/vps/environment.yaml`, and the vps environment is an empty k3s with no Kore release.

## Before the run

1. The shared items of the vps proof ideas are true. Check these items:
   - The [istio-cni values file](https://github.com/corekraft/kore/issues/3960) is on main.
   - The [Gateway API and metrics-server owners](https://github.com/corekraft/kore/issues/3961) is on main, and the five steps of its decision have run and passed on kore-vps.
   - The [in-cluster CA proof](https://github.com/corekraft/kore/issues/3962) is proven.
   - The [name mapping ticket](https://github.com/corekraft/kore/issues/3174) is on main.
   - `kore platform bootstrap --environment vps` has run.
   - The proof branch holds only this flag on.
2. Crossplane and `kore-crossplane-functions` come first. The vps overlay holds both: Crossplane has mirror values, and the functions have a component source.
3. Nothing in the flag catalog requires another flag for this one. The flag is `platform-organization-service-apis`, which applies to vps.
4. The [Argo CD delivery idea](0181-prove-platform-argocd-delivery-on-kore-vps.md) needs this flag first, so this idea runs before it.
5. The vps preflight needs two release locks, whatever flags are on. The release attaches both files: `platform-charts.lock.json` and `template-images.lock.json`.

## Commands and what each must print

Run every command from the Mac.

1. `kore status --environment vps --json`, before the flag is on. It prints the status `gated-off`. The usage text says it reports gated-off without reading the cluster while the flag is off.
2. `kubectl --context kore-vps get crd organizations.platform.kore.dev services.platform.kore.dev`, before the install. It prints `NotFound` for both names.
3. `kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>`, on the proof branch with the flag on. The preflight checks both locks first. It exits 0.
4. `kubectl --context kore-vps get crd organizations.platform.kore.dev services.platform.kore.dev`, after the install. It prints both names with their age.
5. `kore status --environment vps --json`, after the install. It prints status `ready` with an empty `claims` list, so it no longer prints `gated-off`. This flag alone renders no Organization claim, so the list is empty. It exits 0.
6. `kore platform status --environment vps --json`, after the install. The row `kore-platform-apis` reports status `ready`. It exits 0.

Fail: step 3 exits non-zero, step 5 prints `gated-off` or any status other than `ready`, or step 6 shows the row `kore-platform-apis` not ready.

This idea does not check the platform Organization claim. The chart that renders it, `infra/charts/platform-keycloak`, is on only while `platform-portal` is on, so with this flag alone no claim exists to check. The [Prove platform-portal on kore-vps](0183-prove-platform-portal-on-kore-vps.md) idea checks it.

## Steps with no command today

None. Every step has a command.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `platform-organization-service-apis` in vps, then `harness flag activate`.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-organization-service-apis
- Environment: kore-vps
- Run: organization-service-apis-kore-vps
- Build: 154d4c102b729fdd5b1207a75421f9c70fa70934
- Wiring: platform-organization-service-apis on; features sha256:aa6ff4376e1db4723c292e36f21949015baa9c29ca2750403e381e62a4d04692
- Path: infra/charts/platform-apis
- Evidence: https://github.com/corekraft/kore/issues/1404#issuecomment-7587144986
- Recorded: 2026-12-10

Step 4: kore platform up exited 0. Step 5: both custom resource definitions show. Step 6: kore status exited 0, ready, empty claims. Step 7: platform status exited 0, kore-platform-apis is ready, each earlier ready row stays ready.
