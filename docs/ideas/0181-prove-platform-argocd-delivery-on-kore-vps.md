---
summary: Argo CD and its two delivery releases install on kore-vps and reach ready, the first step of platform delivery
hypothesis: With platform-argocd-delivery on, kore platform up installs Argo CD and the config and golden path delivery releases on kore-vps, and they reach ready.
expected-outcome: The argocd, kore-config-delivery and kore-golden-path-delivery rows report ready, argocd-server runs 1/1, and the ApplicationSet CRD exists.
measurement: From the Mac, in order: kore platform status --environment vps --json; kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>; kore platform status --environment vps --json; kubectl --context kore-vps --namespace argocd get deployment argocd-server; kubectl --context kore-vps get crd applicationsets.argoproj.io. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4029
outcome: confirmed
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
7. On vps, `platform-shared-gateway` is on in the same run or before it. The [step 3 ruling](https://github.com/corekraft/kore/issues/1404#issuecomment-7593762924) adds this condition.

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

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-argocd-delivery
- Environment: vps
- Run: vps-shared-gateway-argocd
- Build: 271645962df315538eca5032e45979995296c837
- Wiring: platform-argocd-delivery off; features sha256:dfd76e6e287b1d40a37bf86cb4fe022aee6367bb402f26f8d57a0fecf4db2751
- Path: kore platform up on kore-vps: the argocd, kore-config-delivery and kore-golden-path-delivery releases
- Evidence: Run of 2026-12-10 from commit b862d07ab: https://github.com/corekraft/kore/issues/1404#issuecomment-7593220940 ; outside check https://github.com/corekraft/kore/actions/runs/48593874318
- Recorded: 2026-12-10

Confirmed. The run used commit b862d07ab7b3489c580059e5321bc305bd808c72, a commit of main, and the v0.61.0 lock files. It also used an overlay edit that is not committed. The edit turns on platform-organization-service-apis, k3s-registry-trust, platform-argocd-delivery and platform-shared-gateway. kore platform up exited 0.

The rows argocd, kore-config-delivery and kore-golden-path-delivery are ready. argocd-server is 1/1, and the ApplicationSet CRD exists. After 10 minutes, all 8 Applications showed Synced and Healthy. This run is not a first install, because the earlier up that failed had installed Argo CD. One run proves platform-shared-gateway and platform-argocd-delivery together.

One pass item did not hold as written. Before up, the routes delivery-probe and golden-path-example had Accepted=True. Argo CD removed them. The routes delivery-probe-shared and golden-path-example-shared on kore-gateway replace them. Both have Accepted=True.

The old app Gateways were not Programmed. No route was on kore-gateway before up. The advisor ruled this a pass: https://github.com/corekraft/kore/issues/1404#issuecomment-7593762924
