---
status: blocked
summary: The age check for the verdict ConfigMap (#3258, ADR 0226) does not pass. An Argo-created ConfigMap in namespace observability is not shown from the repository, and a repeat verdict of the same app, flag and window kind is not told from the first by age, so the notice would miss it.
date: 2026-12-06
last-verified: 2026-12-06
---

# Finding: the verdict ConfigMap age check does not pass

Source: [#3258](https://github.com/corekraft/kore/issues/3258) step 3, under [ADR 0226](../decisions/0226-the-judge-writes-a-verdict-manifest-to-git-and-argo-creates-the-configmap.md). The advisor's decision on [#3450](https://github.com/corekraft/kore/issues/3450) says: if the age check fails, stop and report.

## The two questions

1. Does an Argo-created ConfigMap carry the age the alert rule reads?
2. How is a repeat verdict told from the first?

## What the rule reads

The notify-only rule `KoreWindowVerdictNotice` (the contract spec `tools/kore/integration/config/platform-alert-rules-window-verdict.spec.ts`) reads

```
time() - kube_configmap_created{namespace="observability", configmap=~"kore-window-verdict-(refuted|inconclusive)-[a-z0-9.-]+-(dark|flag-proof)"}
```

and fires while that age is under 900 seconds. The series is the object's creation time.

## Question 1: an Argo-created ConfigMap carries the age: not shown from the repository

What the repository shows:

- `infra/environments/common/values/prometheus.yaml` sets the kube-state-metrics `collectorsExclude` to `["secrets"]` only, so the configmap collector is not excluded. Upstream, that collector exports `kube_configmap_created` for the pinned v2.20.0; that upstream behaviour is not re-checked here.
- The Argo Applications in the repository sync with `ServerSideApply=true`, `ApplyOutOfSyncOnly=true`, `PruneLast=true`, `prune: false` and `selfHeal: true`, and none sets `Replace` or `Force` (`infra/charts/platform-config-delivery/templates/applications.yaml`). A sync therefore creates an object once and updates it afterwards.

What the repository does not show:

- No Argo Application in the repository syncs a git path into namespace `observability`. The git-sourced ApplicationSet (`infra/charts/golden-path-delivery/templates/applicationset.yaml`) syncs `infra/services/*.yaml` and `infra/charts/golden-path-workload` into service namespaces, and the platform-config Applications pull OCI charts. So the path ADR 0226 names, `infra/window-verdicts/<environment>`, has no Argo source in this repository.
- That `creationTimestamp` is set by the API server on the first create is Kubernetes behaviour, not something the repository states.

Result: an Argo-created ConfigMap in `observability` cannot be shown from the repository.

## Question 2: a repeat verdict is not told from the first: the check fails

- The ConfigMap name is `kore-window-verdict-<outcome>-<app>-<flag>-<window>` (#3257's contract). It carries no window identity. The outcome record is per window (`infra/app-outcomes/<environment>/<flag>/<start>_<end>.json`), so two windows of the same kind give the same name.
- A repeat writes the same manifest path with a different `data.record`. Argo updates the object in place. `creationTimestamp` never changes, so `kube_configmap_created` keeps the first object's age.
- The rule therefore notices a repeat only while the first object is younger than 900 seconds. After that a repeat verdict is never noticed. The contract spec states the designed behaviour, "a repeated verdict leaves the one ConfigMap it already has", and that is the behaviour that hides the repeat from the rule.

Result: fails. A refuted or inconclusive repeat is not noticed once the first verdict's ConfigMap is 15 minutes old.

## Verdict: blocked

Exact reasons:

1. The repository does not show an Argo-created ConfigMap in namespace `observability`: no git Application syncs a path into that namespace.
2. A repeat verdict of the same app, flag and window kind has the same name, so its age equals the first's and the rule cannot notify it.

The capability requests for the credential (Secrets) and the path (Host and node) are not filed in this slice. They come after this check, and the advisor said to stop here.

## What would settle it

- A decision on the name, by the advisor on #3257's contract: a per-window token in the ConfigMap name, or an accepted loss of repeat notices. The rule's pattern `[a-z0-9.-]+` between the app-flag part and the window kind already admits a token, so the rule would not need a new regex; the naming decision is #3257's.
- An Argo Application that syncs `infra/window-verdicts/<environment>` into namespace `observability`. It belongs to the platform's delivery product (`infra/charts/platform-config-delivery`), which this slice does not edit.

Until both are settled, `window-verdict-alerts` stays off and this finding stays blocked.
