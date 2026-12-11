---
summary: Keycloak and Backstage install on kore-vps and reach ready, the portal the suborg tenancy realms need
hypothesis: With platform-portal on, kore platform up installs the Keycloak operator, the Keycloak provider, the platform Keycloak and Backstage on kore-vps, and they reach ready.
expected-outcome: The four portal rows report ready, the Keycloak CRD exists, the keycloak statefulset runs 1/1, and the platform Organization claim is Ready in kore status.
measurement: From the Mac, in order: kore platform status --environment vps --json; kubectl --context kore-vps get crd keycloaks.k8s.keycloak.org; kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>; kubectl --context kore-vps get crd keycloaks.k8s.keycloak.org; kubectl --context kore-vps --namespace keycloak get statefulset keycloak; kubectl --context kore-vps get organization.platform.kore.dev/platform; kore status --environment vps --json; kore platform status --environment vps --json. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4031
outcome: confirmed
---

# Idea 0183: Prove platform-portal on kore-vps

The portal is the set of components that carry the flag `platform-portal`. The Keycloak operator and provider are in the `core` phase. The platform Keycloak and Backstage are in the `configuration` phase. All are in `infra/catalog/components.yaml`. Keycloak's images already have vps mirror values in `infra/environments/vps/environment.yaml`. The flag is off there, and the vps environment is an empty k3s with no Kore release.

## Before the run

1. The shared items of the vps proof ideas are true. Check these items:
   - The [istio-cni values file](https://github.com/corekraft/kore/issues/3960) is on main.
   - The [Gateway API and metrics-server owners](https://github.com/corekraft/kore/issues/3961) is on main, and the five steps of its decision have run and passed on kore-vps.
   - The [in-cluster CA proof](https://github.com/corekraft/kore/issues/3962) is proven.
   - The [name mapping ticket](https://github.com/corekraft/kore/issues/3174) is on main.
   - `kore platform bootstrap --environment vps` has run.
   - The proof branch holds this flag on, plus `platform-organization-service-apis`, which main does not have on yet (item 2).
2. [Prove platform-organization-service-apis on kore-vps](0182-prove-platform-organization-service-apis-on-kore-vps.md) comes first. The proof branch turns its flag on, because main does not have it on. The platform Keycloak depends on `kore-platform-apis`. Its readiness check names the platform Organization claim, which step 6 checks.
3. **Open owner decision: `portal-staged-install`.** With this flag on, the platform Keycloak and Backstage install after the Argo CD delivery wait. The catalog marks them `startsAfterDelivery`. With this flag off, they install in the configuration phase. The owner must decide whether vps turns it on for this first run. Either answer keeps the two release locks in step 3.
4. The catalog does not require this flag for this one. The local environment turned it on after its own run, and the vps overlay has it off. The delivery wait runs only while `platform-argocd-delivery` is on. So this idea does not need the Argo CD delivery idea, whatever item 3 answers.
5. The vps preflight needs two release locks, whatever flags are on. The release attaches both files: `platform-charts.lock.json` and `template-images.lock.json`.

## Commands and what each must print

Run every command from the Mac.

1. `kore platform status --environment vps --json`, before the flag is on. The rows `keycloak-operator`, `keycloak-provider`, `kore-platform-keycloak` and `kore-platform-backstage` each report status `gated-off`. It exits 0.
2. `kubectl --context kore-vps get crd keycloaks.k8s.keycloak.org`, before the install. It prints `NotFound`.
3. `kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>`, on the proof branch with `platform-portal` and `platform-organization-service-apis` on. The preflight checks both locks first. It exits 0.
4. `kubectl --context kore-vps get crd keycloaks.k8s.keycloak.org`, after the install. It prints the CRD name.
5. `kubectl --context kore-vps --namespace keycloak get statefulset keycloak`. It prints `keycloak` with READY `1/1`.
6. `kubectl --context kore-vps get organization.platform.kore.dev/platform`. It prints a row named `platform`, the platform Organization claim.
7. `kore status --environment vps --json`, after the install. Its `claims` list holds the `platform` claim with `ready` true, and it exits 0. It exits 1 while a claim is not ready.
8. `kore platform status --environment vps --json`, after the install. The four rows from step 1 report status `ready`. It exits 0.

Fail: step 3 exits non-zero, or step 5 shows the statefulset below `1/1`. Fail also when step 7 shows the `platform` claim not ready, or a row in step 8 is not ready. The row of a claim gives its reason.

## Steps with no command today

None. Every step has a command.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `platform-portal` in vps, then `harness flag activate`.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-portal
- Environment: vps
- Run: vps-dns-portal
- Build: 4797b5327cc293f8a7814f79850fd75f585a273f
- Wiring: platform-portal off; features sha256:f5e8469c99d5b3f7f772d3133eb1343941bf222e0c97f415f04c377bd48e734d
- Path: kore platform up on kore-vps: the Keycloak operator, the Keycloak provider, the platform Keycloak and Backstage
- Evidence: Combined run of 2026-12-11 from commit 4797b5327: https://github.com/corekraft/kore/issues/1404#issuecomment-7609953538 ; pre-install reads https://github.com/corekraft/kore/issues/1404#issuecomment-7598744089 ; outside check https://github.com/corekraft/kore/actions/runs/48713863551
- Recorded: 2026-12-11

Confirmed. The run used commit 4797b5327cc293f8a7814f79850fd75f585a273f, a commit of main, and the v0.66.0 lock files. It also used an overlay edit that is not committed. The edit turns on platform-dns, platform-portal, portal-staged-install and postgresql-image-mirror. One kore platform up exited 0 and proves platform-dns and platform-portal together. The Keycloak CRD exists, the keycloak statefulset is 1/1, and the claim platform is Ready in kore status. The rows keycloak-operator, keycloak-provider, kore-platform-keycloak and kore-platform-backstage are ready. The reads before the first install are from the run of 2026-12-10, which installed the CRD and failed at Backstage with platform-dns off.

I corrected the Build line by hand. The record command wrote the commit of the checkout that recorded the outcome, `2516c3734`. The run used `4797b5327cc293f8a7814f79850fd75f585a273f`.
