---
status: blocked
summary: The age check for the verdict ConfigMap (#3258, "The judge writes a verdict manifest to git, and Argo creates the ConfigMap") does not yet pass. A repeat verdict is now named apart by a per-window token, so that question is settled. An Argo-created ConfigMap in namespace observability is not yet shown from the repository: no Argo Application syncs the git path into observability until #3486 lands and the live proof runs.
date: 2026-12-06
last-verified: 2026-12-06
---

# Finding: the verdict ConfigMap age check does not yet pass

Source: [#3258](https://github.com/corekraft/kore/issues/3258) step 3, under [The judge writes a verdict manifest to git, and Argo creates the ConfigMap](../decisions/0228-the-judge-writes-a-verdict-manifest-to-git-and-argo-creates-the-configmap.md). The advisor's decision on [#3450](https://github.com/corekraft/kore/issues/3450) says: if the age check fails, stop and report. The advisor's decision on #3258 (comments 7454941842 and 7454943380, 2026-12-06) settles the repeat question and names the follow-ups.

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
- The git manifests have their own path, `infra/window-verdicts/<environment>/`, with an empty `.gitkeep` for each overlay environment (`local`, `managed-example`, `vps`).

What the repository does not show:

- No Argo Application in the repository syncs a git path into namespace `observability`. The git-sourced ApplicationSet (`infra/charts/golden-path-delivery/templates/applicationset.yaml`) syncs `infra/services/*.yaml` and `infra/charts/golden-path-workload` into service namespaces, and the platform-config Applications pull OCI charts. So `infra/window-verdicts/<environment>` has no Argo source yet. That Application is [#3486](https://github.com/corekraft/kore/issues/3486), owned by the operator portal and GitOps product.
- That `creationTimestamp` is set by the API server on the first create is Kubernetes behaviour, not something the repository states.

Result: open. An Argo-created ConfigMap in `observability` cannot be shown from the repository until #3486 lands and the live proof on kore-vps shows `kube_configmap_created` for the object with the right age.

## Question 2: a repeat verdict is not told from the first: settled by the token

- Before the token, the ConfigMap name was `kore-window-verdict-<outcome>-<app>-<flag>-<window>`, with no window identity. The outcome record is per window (`infra/app-outcomes/<environment>/<flag>/<start>_<end>.json`), so two windows of the same kind gave the same name. A repeat then rewrote the first object, Argo kept its `creationTimestamp`, and the rule could not notice it after 900 seconds.
- The name is now `kore-window-verdict-<outcome>-<app>-<flag>-<token>-<window>`, where `<token>` is the window start stamp from the record's file name, lowercased, letters and digits only (for example `20261123t100000000z`). Two windows of one kind are two objects with two creation times, so the rule sees the newer one. The same window judged again to the same outcome keeps its name and gives no new notice. A different outcome for the same window gives its own name.
- The rule's pattern `[a-z0-9.-]+` already admits the token, so the rule's regex is unchanged. The contract spec in `tools/kore` (filed as [#3485](https://github.com/corekraft/kore/issues/3485)) still states the name without the token; the rule accepts both forms, so neither waits on the other.

Result: passes. A refuted or inconclusive new window gets its own object, and the age rule can notice it.

## Verdict: blocked

Exact reason:

1. The repository does not yet show an Argo-created ConfigMap in namespace `observability`: no git Application syncs `infra/window-verdicts/<environment>` into that namespace. The Application is [#3486](https://github.com/corekraft/kore/issues/3486).

The capability requests from the #3450 decision are filed. They block #1524's read step only, not this check, and not the writer:

- Secrets: the read credential, its rotation and revocation owner, [#3496](https://github.com/corekraft/kore/issues/3496).
- Host and node: the network path from the delivery host to kore-vps, [#3497](https://github.com/corekraft/kore/issues/3497).

## What would settle it

- [#3486](https://github.com/corekraft/kore/issues/3486) lands: an Argo CD Application that syncs `infra/window-verdicts/<environment>` into namespace `observability`, behind a flag that starts off.
- A live proof of `window-verdict-alerts` on kore-vps shows `kube_configmap_created` for an Argo-created verdict ConfigMap in `observability`, with the age the rule reads. If the series is missing or the age is wrong, the question reopens as a challenged brief with fresh challengers; it never falls back to a standing credential on kore-agents.

Until both are settled, `window-verdict-alerts` stays off and this finding stays blocked.
