---
summary: A suborg on kore-vps gets its own labelled namespace and quota, the first tenancy proof on the vps environment
hypothesis: With suborg-tenancy on, an Organization record for a suborg on kore-vps composes a namespace labelled with its organization and a suborg-quota ResourceQuota.
expected-outcome: The suborg namespace carries the organization label, its suborg-quota matches the record, and kore status reports the suborg Organization claim ready.
measurement: From the Mac, in order: kore validate --environment vps --json; kore validate --environment vps; kore platform up --environment vps; kubectl --context kore-vps get namespace <suborg> --show-labels; kubectl --context kore-vps --namespace <suborg> get resourcequota suborg-quota; kore status --environment vps --json. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4032
---

# Idea 0184: Prove suborg-tenancy on kore-vps

Suborg tenancy makes each suborg an Organization claim with its own namespace and quota. The composition is `infra/charts/platform-apis/templates/organization-composition.yaml`, and under this flag it composes a Namespace named for the suborg and a ResourceQuota named `suborg-quota`. The catalog requires three flags first: `platform-organization-service-apis`, `platform-argocd-delivery` and `platform-portal`. The flag is off in `infra/environments/vps/environment.yaml`, and the vps environment is an empty k3s with no Kore release.

## Before the run

1. The shared items of the vps proof ideas are true: the [istio-cni values file](https://github.com/corekraft/kore/issues/3960), the [Gateway API and metrics-server owners](https://github.com/corekraft/kore/issues/3961), the [in-cluster CA proof](https://github.com/corekraft/kore/issues/3962), the [name mapping ticket](https://github.com/corekraft/kore/issues/3174), the `kore platform bootstrap --environment vps` run, and the proof branch that holds only this flag on.
2. These three ideas are proven first, because the catalog requires their flags: [Prove platform-organization-service-apis on kore-vps](0182-prove-platform-organization-service-apis-on-kore-vps.md), [Prove platform-argocd-delivery on kore-vps](0181-prove-platform-argocd-delivery-on-kore-vps.md) and [Prove platform-portal on kore-vps](0183-prove-platform-portal-on-kore-vps.md).
3. A suborg record exists for vps: `infra/environments/vps/organizations/<suborg>.json`. **Today no such record exists**, and no command creates one. Only the local environment has one, a record named `canary`. The record is a commit, written by hand like that one. The owner names the suborg. Its parent is `platform`, and its quota is set by the owner.
4. The vps overlay records `cluster.serviceCidr`, which this flag needs only with the network policy flag. The vps overlay records `10.43.0.0/16`.

## Commands and what each must print

Run every command from the Mac. `<suborg>` is the name the owner chose.

1. `kore validate --environment vps --json`, before the record is committed. It lists no suborg under the organizations.
2. `kore validate --environment vps`, after the record is committed. It exits 0. Warnings may print, and they do not change the exit status. The suborg is listed with its default zone, the suborg name under the platform domain.
3. `kore platform up --environment vps`, on the proof branch with the flag on. It exits 0.
4. `kubectl --context kore-vps get namespace <suborg> --show-labels`. It prints the namespace with the label `platform.kore.dev/organization=<suborg>` and the label `platform.kore.dev/tenant=platform`.
5. `kubectl --context kore-vps --namespace <suborg> get resourcequota suborg-quota`. It prints a row whose requested CPU, memory, storage and pods match the record's quota.
6. `kore status --environment vps --json`. It prints the suborg's Organization claim with `ready` true, and it exits 0.

Fail: step 3 exits non-zero, step 5 shows a quota that differs from the record, or step 6 reports the claim not ready. The claim's reason is printed in its row.

## Steps with no command today

- Creating the suborg record (see item 3 above). Only a commit creates it.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `suborg-tenancy` in vps, then `harness flag activate`.
