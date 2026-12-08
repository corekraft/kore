---
summary: The Organization and Service APIs install on kore-vps and the platform Organization claim reaches Ready
hypothesis: With platform-organization-service-apis on, kore platform up installs the Organization and Service APIs on kore-vps, and the platform Organization claim becomes Ready.
expected-outcome: Both CRDs exist, kore status reports the platform Organization claim ready instead of gated-off, and the kore-platform-apis row reports ready.
measurement: From the Mac, in order: kore status --environment vps --json; kubectl --context kore-vps get crd organizations.platform.kore.dev services.platform.kore.dev; kore platform up --environment vps; kubectl --context kore-vps get organization.platform.kore.dev/platform; kore status --environment vps --json; kore platform status --environment vps --json. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4030
---

# Idea 0180: Prove platform-organization-service-apis on kore-vps

The Organization and Service APIs come from the `kore-platform-apis` chart, `infra/charts/platform-apis`. Its catalog entry is in the `configuration` phase, after Crossplane and `kore-crossplane-functions`, and it owns the two CRDs `organizations.platform.kore.dev` and `services.platform.kore.dev`. The flag is off in `infra/environments/vps/environment.yaml`, and the vps environment is an empty k3s with no Kore release.

## Before the run

1. The shared items of the vps proof ideas are true: the [istio-cni values file](https://github.com/corekraft/kore/issues/3960), the [Gateway API and metrics-server owners](https://github.com/corekraft/kore/issues/3961), the [in-cluster CA proof](https://github.com/corekraft/kore/issues/3962), the [name mapping ticket](https://github.com/corekraft/kore/issues/3174), the `kore platform bootstrap --environment vps` run, and the proof branch that holds only this flag on.
2. Crossplane and `kore-crossplane-functions` are installed. Both are in the vps overlay: Crossplane has mirror values, and the functions have a component source.
3. Nothing in the flag catalog requires another flag for this one. The flag is `platform-organization-service-apis`, which applies to vps.
4. The [Argo CD delivery idea](0179-prove-platform-argocd-delivery-on-kore-vps.md) needs this flag first, so this idea runs before it.

## Commands and what each must print

Run every command from the Mac.

1. `kore status --environment vps --json`, before the flag is on. It prints the status `gated-off`. The usage text says it reports gated-off without reading the cluster while the flag is off.
2. `kubectl --context kore-vps get crd organizations.platform.kore.dev services.platform.kore.dev`, before the install. It prints `NotFound` for both names.
3. `kore platform up --environment vps`, on the proof branch with the flag on. This run has no locks, because the usage text says `up` reads the locks only while `platform-argocd-delivery` is on. It exits 0.
4. `kubectl --context kore-vps get crd organizations.platform.kore.dev services.platform.kore.dev`, after the install. It prints both names with their age.
5. `kubectl --context kore-vps get organization.platform.kore.dev/platform`. It prints a row named `platform`, the platform Organization claim. The readiness check of `kore-platform-keycloak` names this same object.
6. `kore status --environment vps --json`, after the install. It prints the platform Organization claim with `ready` true, and it exits 0.
7. `kore platform status --environment vps --json`. The row `kore-platform-apis` reports status `ready`.

Fail: step 3 exits non-zero, or step 6 reports the claim not ready. The claim's reason is printed in the row.

## Steps with no command today

None. Every step has a command.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `platform-organization-service-apis` in vps, then `harness flag activate`.
