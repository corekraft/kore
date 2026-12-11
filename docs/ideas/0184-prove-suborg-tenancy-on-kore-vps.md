---
summary: A suborg on kore-vps gets its own labelled namespace and quota, the first tenancy proof on the vps environment
hypothesis: With suborg-tenancy on, an Organization record for a suborg on kore-vps composes a namespace labelled with its organization and a suborg-quota ResourceQuota.
expected-outcome: The suborg namespace carries the organization label, its suborg-quota matches the record, and kore status reports the suborg Organization claim ready.
measurement: From the Mac, in order: kore validate --environment vps --json; kore validate --environment vps --json; kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>; kubectl --context kore-vps get namespace <suborg> --show-labels; kubectl --context kore-vps --namespace <suborg> get resourcequota suborg-quota; kore status --environment vps --json. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4032
---

# Idea 0184: Prove suborg-tenancy on kore-vps

Suborg tenancy makes each suborg an Organization claim with its own namespace and quota. The composition is `infra/charts/platform-apis/templates/organization-composition.yaml`, and under this flag it composes a Namespace named for the suborg and a ResourceQuota named `suborg-quota`. The catalog requires three flags first: `platform-organization-service-apis`, `platform-argocd-delivery` and `platform-portal`. The flag is off in `infra/environments/vps/environment.yaml`, and the vps environment is an empty k3s with no Kore release.

## Before the run

1. The shared items of the vps proof ideas are true. Check these items:
   - The [istio-cni values file](https://github.com/corekraft/kore/issues/3960) is on main.
   - The [Gateway API and metrics-server owners](https://github.com/corekraft/kore/issues/3961) is on main, and the five steps of its decision have run and passed on kore-vps.
   - The [in-cluster CA proof](https://github.com/corekraft/kore/issues/3962) is proven.
   - The [name mapping ticket](https://github.com/corekraft/kore/issues/3174) is on main.
   - `kore platform bootstrap --environment vps` has run.
   - The proof branch holds this flag on, plus the three flags in item 2, which main does not have on yet.
2. The proof branch turns on `platform-organization-service-apis`, `platform-argocd-delivery` and `platform-portal`. Main has none of them on. The catalog refuses an overlay with `suborg-tenancy` on while one of them is off. Their own ideas run first: [Prove platform-organization-service-apis on kore-vps](0182-prove-platform-organization-service-apis-on-kore-vps.md), then [Prove platform-argocd-delivery on kore-vps](0181-prove-platform-argocd-delivery-on-kore-vps.md) and [Prove platform-portal on kore-vps](0183-prove-platform-portal-on-kore-vps.md).
3. A suborg record must exist for vps: `infra/environments/vps/organizations/<suborg>.json`. Today no such record exists, and no command creates one.
4. The local environment has one, a record named `canary`. Write the vps record by hand, as a commit, like that one. The owner names the suborg. The parent is `platform`. The owner sets the quota. The record is merged to main before the run, because the proof branch holds only its flags uncommitted, and `HEAD` must be a commit of main.
5. The vps overlay records `cluster.serviceCidr`, which this flag needs only with the network policy flag. The vps overlay records `10.43.0.0/16`.
6. The vps preflight needs two release locks, whatever flags are on. The release attaches both files: `platform-charts.lock.json` and `template-images.lock.json`.
7. While `platform-argocd-delivery` is on, `kore platform up` writes the URL of `origin` and `HEAD` into Argo CD. The checkout must meet three conditions. Its `origin` URL is `https://github.com/corekraft/kore.git`, with no credential. Its `HEAD` is a commit of main. The proof flags stay uncommitted.

## Commands and what each must print

Run every command from the Mac. `<suborg>` is the name the owner chose.

1. `kore validate --environment vps --json`, before the record commit. Its output has no `organizations` key. The key appears only when a suborg record exists. It exits 0.
2. `kore validate --environment vps --json`, after the record commit. Its `organizations` key lists the suborg with its default zone, the suborg name under the platform domain. It exits 0. Warnings print on stderr and do not change the exit status.
3. `kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>`, on the proof branch with the three flags in item 2 on and `suborg-tenancy` on. The preflight checks both locks first. It exits 0.
4. `kubectl --context kore-vps get namespace <suborg> --show-labels`. It prints the namespace with the label `platform.kore.dev/organization=<suborg>` and the label `platform.kore.dev/tenant=platform`, where `platform` is the record's parent.
5. `kubectl --context kore-vps --namespace <suborg> get resourcequota suborg-quota`. Its hard fields `requests.cpu`, `requests.memory`, `requests.storage` and `pods` equal the record's `quota` fields `requests.cpu`, `requests.memory`, `storage` and `pods`.
6. `kore status --environment vps --json`. It prints the suborg's Organization claim with `ready` true, and it exits 0.

Fail: step 3 exits non-zero, step 5 shows a quota that differs from the record, or step 6 reports the claim not ready. The claim's row gives its reason.

## Steps with no command today

- Creating the suborg record (see item 3 above). Only a commit creates it.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `suborg-tenancy` in vps, then `harness flag activate`.
