---
summary: Argo CD and its two delivery releases install on kore-vps and reach ready, the first step of platform delivery
hypothesis: With platform-argocd-delivery on, kore platform up installs Argo CD and the config and golden path delivery releases on kore-vps, and they reach ready.
expected-outcome: The argocd, kore-config-delivery and kore-golden-path-delivery rows report ready, argocd-server runs 1/1, and the ApplicationSet CRD exists.
measurement: From the Mac, in order: kore platform status --environment vps --json; kore local fetch-lock --output <file> --commit <sha>; kore platform up --environment vps --platform-chart-lock <file> --platform-template-lock <file>; kore platform status --environment vps --json; kubectl --context kore-vps --namespace argocd get deployment argocd-server; kubectl --context kore-vps get crd applicationsets.argoproj.io. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4029
---

# Idea 0179: Prove platform-argocd-delivery on kore-vps

Argo CD delivers the cluster part of the platform. The catalog entries are `argocd` in the `core` phase, and `kore-config-delivery` and `kore-golden-path-delivery` in the `configuration` phase, all in `infra/catalog/components.yaml`, each gated by `platform-argocd-delivery`. The flag is off in `infra/environments/vps/environment.yaml`, and the vps environment is an empty k3s with no Kore release.

## Before the run

1. The shared items of the vps proof ideas are true: the [istio-cni values file](https://github.com/corekraft/kore/issues/3960), the [Gateway API and metrics-server owners](https://github.com/corekraft/kore/issues/3961), the [in-cluster CA proof](https://github.com/corekraft/kore/issues/3962), the [name mapping ticket](https://github.com/corekraft/kore/issues/3174), the `kore platform bootstrap --environment vps` run, and the proof branch that holds only this flag on.
2. [Prove platform-organization-service-apis on kore-vps](0180-prove-platform-organization-service-apis-on-kore-vps.md) is proven first. `kore-config-delivery` depends on `kore-platform-apis`, and the Organization flag turns that on. The catalog states the dependency; nothing else in the flag catalog requires it.
3. Two release locks exist, and `kore platform up` refuses without both. The chart lock, `platform-charts.lock.json`, comes from `kore local fetch-lock --output <file> --commit <sha>`. That command downloads the charts artifact of the commit with `gh`, and the artifact is kept 30 days. The image lock, `template-images.lock.json`, is the one the release attaches. **This repository has no command that produces the template lock.** It must come from the release.
4. The vps preflight passes. It needs the tailnet reachable, the sops recipient, and no diff from `mise run vps-check`.

## Commands and what each must print

Run every command from the Mac.

1. `kore platform status --environment vps --json`, before the flag is on. It prints one row each for `argocd`, `kore-config-delivery` and `kore-golden-path-delivery`, each with status `gated-off` and detail `gated off: feature platform-argocd-delivery is off in vps`. It exits 0.
2. `kore local fetch-lock --output <file> --commit <sha>`. It writes the chart lock to `<file>` and exits 0.
3. `kore platform up --environment vps --platform-chart-lock <file> --platform-template-lock <file>`, on the proof branch with the flag on. It names any missing prerequisite once, before any change. It exits 0 when every component is installed.
4. `kore platform status --environment vps --json`, after the install. The three rows above report status `ready`. It exits 0.
5. `kubectl --context kore-vps --namespace argocd get deployment argocd-server`. It prints `argocd-server` with READY `1/1`.
6. `kubectl --context kore-vps get crd applicationsets.argoproj.io`. It prints the CRD name, which the `kore-config-delivery` readiness check names.

Fail: step 3 exits non-zero, or step 4 shows a row not ready.

## Steps with no command today

- Producing the template image lock. The release attaches it, and no command in this repository makes it.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `platform-argocd-delivery` in vps, then `harness flag activate`.
