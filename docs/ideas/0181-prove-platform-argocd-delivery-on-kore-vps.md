---
summary: Argo CD and its two delivery releases install on kore-vps and reach ready, the first step of platform delivery
hypothesis: With platform-argocd-delivery on, kore platform up installs Argo CD and the config and golden path delivery releases on kore-vps, and they reach ready.
expected-outcome: The argocd, kore-config-delivery and kore-golden-path-delivery rows report ready, argocd-server runs 1/1, and the ApplicationSet CRD exists.
measurement: From the Mac, in order: kore platform status --environment vps --json; kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>; kore platform status --environment vps --json; kubectl --context kore-vps --namespace argocd get deployment argocd-server; kubectl --context kore-vps get crd applicationsets.argoproj.io. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4029
---

# Idea 0181: Prove platform-argocd-delivery on kore-vps

Argo CD delivers the cluster part of the platform. The catalog entries are `argocd` in the `core` phase, and `kore-config-delivery` and `kore-golden-path-delivery` in the `configuration` phase, all in `infra/catalog/components.yaml`, each gated by `platform-argocd-delivery`. The flag is off in `infra/environments/vps/environment.yaml`, and the vps environment is an empty k3s with no Kore release.

## Before the run

1. The shared items of the vps proof ideas are true. Check these items:
   - The [istio-cni values file](https://github.com/corekraft/kore/issues/3960) is on main.
   - The [Gateway API and metrics-server owners](https://github.com/corekraft/kore/issues/3961) is on main, and the five steps of its decision have run and passed on kore-vps.
   - The [in-cluster CA proof](https://github.com/corekraft/kore/issues/3962) is proven.
   - The [name mapping ticket](https://github.com/corekraft/kore/issues/3174) is on main.
   - `kore platform bootstrap --environment vps` has run.
   - The proof branch holds this flag on, plus `platform-organization-service-apis`, which main does not have on yet (item 2).
2. [Prove platform-organization-service-apis on kore-vps](0182-prove-platform-organization-service-apis-on-kore-vps.md) comes first. The proof branch turns its flag on, because main does not have it on. `kore-golden-path-delivery` depends on `kore-platform-apis`, and the Organization flag turns that on. `kore-config-delivery` depends on `kore-golden-path-delivery`. The catalog states these component dependencies. No flag `requires` entry names them.
3. The vps preflight needs two release locks, whatever flags are on. It refuses `kore platform up` without both.
4. The release attaches both files: `platform-charts.lock.json` and `template-images.lock.json`. The preflight also refuses a lock that release automation did not sign at a version tag. So it refuses a main chart lock, such as the output of `kore local fetch-lock`. **This repository has no command that produces the template lock.** The release must supply it.
5. The vps preflight passes. It needs the tailnet reachable, the sops recipient, and no diff from `mise run vps-check`.
6. While `platform-argocd-delivery` is on, `kore platform up` writes the URL of `origin` and `HEAD` into Argo CD. The checkout must meet three conditions. Its `origin` URL is `https://github.com/corekraft/kore.git`, with no credential. Its `HEAD` is a commit of main. The proof flags stay uncommitted.

## Commands and what each must print

Run every command from the Mac.

1. `kore platform status --environment vps --json`, before the flag is on. It prints one row each for `argocd`, `kore-config-delivery` and `kore-golden-path-delivery`, each with status `gated-off` and detail `gated off: feature platform-argocd-delivery is off in vps`. It exits 0.
2. `kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>`, on the proof branch with the flag on. The preflight checks both locks and names any missing prerequisite once, before any change. It exits 0 when every component installs.
3. `kore platform status --environment vps --json`, after the install. The three rows above report status `ready`. It exits 0.
4. `kubectl --context kore-vps --namespace argocd get deployment argocd-server`. It prints `argocd-server` with READY `1/1`.
5. `kubectl --context kore-vps get crd applicationsets.argoproj.io`. It prints the CRD name, which the `kore-golden-path-delivery` readiness check names.

Fail: step 2 exits non-zero, or step 3 shows a row not ready.

## Steps with no command today

- Producing the template image lock. The release attaches it, and no command in this repository makes it.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `platform-argocd-delivery` in vps, then `harness flag activate`.
