---
summary: Keycloak and Backstage install on kore-vps and reach ready, the portal the suborg tenancy realms need
hypothesis: With platform-portal on, kore platform up installs the Keycloak operator, the Keycloak provider, the platform Keycloak and Backstage on kore-vps, and they reach ready.
expected-outcome: The four portal rows report ready, the Keycloak CRD exists, and the keycloak statefulset runs 1/1.
measurement: From the Mac, in order: kore platform status --environment vps --json; kubectl --context kore-vps get crd keycloaks.k8s.keycloak.org; kore platform up --environment vps; kubectl --context kore-vps --namespace keycloak get statefulset keycloak; kore platform status --environment vps --json. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4031
---

# Idea 0181: Prove platform-portal on kore-vps

The portal is the set of components that carry the flag `platform-portal`: the Keycloak operator and provider in the `core` phase, the platform Keycloak in the `configuration` phase, and Backstage, all in `infra/catalog/components.yaml`. Keycloak's images already have vps mirror values in `infra/environments/vps/environment.yaml`. The flag is off there, and the vps environment is an empty k3s with no Kore release.

## Before the run

1. The shared items of the vps proof ideas are true: the [istio-cni values file](https://github.com/corekraft/kore/issues/3960), the [Gateway API and metrics-server owners](https://github.com/corekraft/kore/issues/3961), the [in-cluster CA proof](https://github.com/corekraft/kore/issues/3962), the [name mapping ticket](https://github.com/corekraft/kore/issues/3174), the `kore platform bootstrap --environment vps` run, and the proof branch that holds only this flag on.
2. [Prove platform-organization-service-apis on kore-vps](0180-prove-platform-organization-service-apis-on-kore-vps.md) is proven first. The platform Keycloak depends on `kore-platform-apis`, and its readiness check names the platform Organization claim.
3. **Open owner decision: `portal-staged-install`.** The platform Keycloak and Backstage start after the Argo CD delivery only when `portal-staged-install` is on, because the catalog marks them `startsAfterDelivery`. The catalog does not require that flag for this one, and the vps overlay has it off. The local environment turned it on after its own run. The owner must decide whether vps turns it on for this first run. If it does, [Prove platform-argocd-delivery on kore-vps](0179-prove-platform-argocd-delivery-on-kore-vps.md) runs first.
4. The Argo CD delivery is not needed for this flag alone. It is needed only if item 3 is answered yes.

## Commands and what each must print

Run every command from the Mac.

1. `kore platform status --environment vps --json`, before the flag is on. The rows `keycloak-operator`, `keycloak-provider`, `kore-platform-keycloak` and `kore-platform-backstage` each report status `gated-off`. It exits 0.
2. `kubectl --context kore-vps get crd keycloaks.k8s.keycloak.org`, before the install. It prints `NotFound`.
3. `kore platform up --environment vps`, on the proof branch with the flag on. Add the two release locks only if item 3 is answered yes. It exits 0.
4. `kubectl --context kore-vps get crd keycloaks.k8s.keycloak.org`, after the install. It prints the CRD name.
5. `kubectl --context kore-vps --namespace keycloak get statefulset keycloak`. It prints `keycloak` with READY `1/1`.
6. `kore platform status --environment vps --json`, after the install. The four rows above report status `ready`. It exits 0.

Fail: step 3 exits non-zero, or step 5 shows the statefulset below `1/1`, or a row in step 6 is not ready.

## Steps with no command today

None. Every step has a command, but the answer to item 3 decides which locks step 3 needs.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `platform-portal` in vps, then `harness flag activate`.
