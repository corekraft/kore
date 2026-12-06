---
status: accepted
summary: The activation judge writes no cluster object. For a refuted or inconclusive window it commits the verdict's ConfigMap manifest to git, and Argo creates the ConfigMap; the writer holds no credential, kube context or network path. Refines ADR 0177 and ADR 0174 for that route.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0225: The judge writes a verdict manifest to git, and Argo creates the ConfigMap

Source: [GitHub issue #3258](https://github.com/corekraft/kore/issues/3258) (plan 19), under #1530 and #3078 (option F, ADR 0177's 2026-12-04 refinement). The choice is recorded on [#3450](https://github.com/corekraft/kore/issues/3450) by the advisor, under [ADR 0222](../../../decisions/0222-the-owner-keeps-only-money.md) rule 2, on 2026-12-06.

Refines: [ADR 0177](../../signals-alerts/decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) (its 2026-12-04 refinement, the verdict pointer) and [ADR 0174](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) (the delivery loop judges, and no in-cluster controller).

## Status

Accepted on 2026-12-06 by the advisor's decision on #3450, option C. The build's age check is recorded as a finding that does not pass: see [the age check](../findings/verdict-configmap-age.md). The notice stays off until that finding is settled.

## Context

ADR 0177 (2026-12-04) has the judge write a verdict ConfigMap, and a notify-only rule read its age. The writer was to call the cluster with a service account on kore-vps. That needs a kube context, a standing write credential on the delivery host and a tailnet path that ADR 0194 blocks. The owner's question on #3437 and #3450 asked for a choice among four routes. The advisor chose option C: the judge writes no cluster object.

## Decision

- **The judge writes no cluster object.** For a refuted or inconclusive window the judge commits the verdict's ConfigMap manifest to git, in the judge-merged change. Argo creates the ConfigMap from that file. No kube context, credential or network path is made for the writer.
- **The manifest is a file under the environment's directory.** It lives at `infra/window-verdicts/<environment>/<name>.yaml`, where `<name>` is the ConfigMap name that the signals-alerts contract states (#3257). The file holds the ConfigMap as JSON-compatible YAML, in namespace `observability`, and its only data is the record pointer. A confirmed verdict writes no file.
- **The writer takes a store, not a client.** The judge's writer receives a file store and nothing that reaches a cluster. Its specs assert that its modules name no kubectl, kubeconfig, kube client, process, network or ConfigMap-create call.
- **The client writer is retired.** The writer that called a cluster client with the ConfigMap, from PR #3448, had no caller and is removed with its client port. The git manifest is the one owner of a verdict's ConfigMap, so no caller can create it both ways.
- **The flag guards the writer.** `window-verdict-alerts` stays off in every overlay. With it off no file is written, so the repository renders as on main.
- **A verdict's lifetime is a git change.** Removing a manifest is a git change. How long manifests are kept is not decided, and nothing deletes them.
- **A repeat verdict is not decided here.** The manifest name carries app, flag and window kind only, so a repeat of the same verdict for the same window kind rewrites the same file. The age check decides whether the notice can tell a repeat from the first, and it does not (see the finding). Naming a repeat apart is a decision for the advisor on the contract of #3257, and this ADR does not make it.

## Consequences

- No credential, kube context or network path is created. Nothing new is needed from Secrets, or from Host and node, for the writer. The readers' access for #1524 is still a separate need, and it is not decided here.
- The notice (the ADR 0177 rule) is not turned on by this ADR. It depends on the age check, which does not pass.
- Argo must sync `infra/window-verdicts/<environment>` into namespace `observability`. The repository has no Argo Application for that path yet; the platform that owns the delivery Applications must add one before the file has any effect.
- ADR 0194's tailnet block is not reversed, and ADR 0147's "who may change prod" is not refined: the writer does not touch production.
- The judge's wiring to call the writer belongs to #1524, which is blocked by #1571. This ADR builds only the writer and its store port.
