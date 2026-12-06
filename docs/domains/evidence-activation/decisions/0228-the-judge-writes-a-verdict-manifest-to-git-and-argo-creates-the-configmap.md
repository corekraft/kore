---
status: accepted
summary: The activation judge writes no cluster object. For a refuted or inconclusive window it commits the verdict's ConfigMap manifest to git, and Argo creates the ConfigMap; the writer holds no credential, kube context or network path. A repeat verdict is named apart by a per-window token. Refines ADR 0177 and ADR 0174 for that route.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0228: The judge writes a verdict manifest to git, and Argo creates the ConfigMap

Source: [GitHub issue #3258](https://github.com/corekraft/kore/issues/3258) (plan 19), under #1530 and #3078 (option F, ADR 0177's 2026-12-04 refinement). The choice is recorded on [#3450](https://github.com/corekraft/kore/issues/3450) by the advisor, under [ADR 0222](../../../decisions/0222-the-owner-keeps-only-money.md) rule 2, on 2026-12-06. The naming of a repeat verdict and the follow-up owners are recorded on #3258 by the advisor, the same day (comments 7454941842 and 7454943380).

Refines: [ADR 0177](../../signals-alerts/decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) (its 2026-12-04 refinement, the verdict pointer) and [ADR 0174](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) (the delivery loop judges, and no in-cluster controller).

## Status

Accepted on 2026-12-06 by the advisor's decision on #3450, option C. The advisor's decision on #3258 settles how a repeat verdict is named (the token, below) and names the two follow-ups: [#3485](https://github.com/corekraft/kore/issues/3485) (signals-alerts: the contract spec, `CAPABILITIES.md` and a dated refinement of ADR 0177) and [#3486](https://github.com/corekraft/kore/issues/3486) (product-portal: the Argo CD Application). This PR does not edit either product's files. The build's age check stays recorded as a finding, now open on one question only: see [the age check](../findings/verdict-configmap-age.md). The notice stays off until that finding is settled.

## Context

ADR 0177 (2026-12-04) has the judge write a verdict ConfigMap, and a notify-only rule read its age. The writer was to call the cluster with a service account on kore-vps. That needs a kube context, a standing write credential on the delivery host and a tailnet path that ADR 0194 blocks. The owner's question on #3437 and #3450 asked for a choice among four routes. The advisor chose option C: the judge writes no cluster object.

## Decision

- **The judge writes no cluster object.** For a refuted or inconclusive window the judge commits the verdict's ConfigMap manifest to git, in the judge-merged change. Argo creates the ConfigMap from that file. No kube context, credential or network path is made for the writer.
- **The manifest is a file under the environment's directory.** It lives at `infra/window-verdicts/<environment>/<name>.yaml`, where `<name>` is `kore-window-verdict-<outcome>-<app>-<flag>-<token>-<window>` (the signals-alerts contract's name, with the per-window token below). The file holds the ConfigMap as JSON-compatible YAML, in namespace `observability`, and its only data is the record pointer. A confirmed verdict writes no file.
- **The writer takes a store, not a client.** The judge's writer receives a file store and nothing that reaches a cluster. Its specs assert that its modules name no kubectl, kubeconfig, kube client, process, network or ConfigMap-create call.
- **The client writer is retired.** The writer that called a cluster client with the ConfigMap, from PR #3448, had no caller and is removed with its client port. The git manifest is the one owner of a verdict's ConfigMap, so no caller can create it both ways.
- **The flag guards the writer.** `window-verdict-alerts` stays off in every overlay. With it off no file is written, so the repository renders as on main.
- **A verdict's lifetime is a git change.** Removing a manifest is a git change. How long manifests are kept is not decided, and nothing deletes them.
- **A repeat verdict gets its own name, by a per-window token.** `<token>` is the window's start stamp from the outcome record's file name (`<start>_<end>.json`, the record that `infra/app-outcomes/<environment>/<flag>/` holds), lowercased, letters and digits only, for example `20261123t100000000z`. Two windows of one kind are two objects, each created with its own `creationTimestamp`, so the age rule sees the newer one. The same window judged again to the same outcome keeps its name and gives no new notice. A different outcome for the same window has a different name and gives its own notice. The rule's pattern `[a-z0-9.-]+` already admits the token, so the rule keeps its regex.
- **Why the token and not an accepted loss.** Without it the name carries app, flag and window kind only, so a repeat rewrites the first object, Argo keeps its `creationTimestamp`, and the rule cannot notice the repeat after 900 seconds. The token is the smallest change that gives each window an object of its own, and it needs no new credential or path.

## Consequences

- No credential, kube context or network path is created. Nothing new is needed from Secrets, or from Host and node, for the writer. The readers' access for #1524 is still a separate need: its two capability requests are filed, Secrets (the credential, its rotation and revocation owner) and Host and node (the path), and each blocks #1524's read step only.
- The notice (the ADR 0177 rule) is not turned on by this ADR. It depends on the age check. The check's repeat question is settled by the token. Its first question, whether an Argo-created ConfigMap carries the age the rule reads, stays open until #3486 lands and the live proof on kore-vps shows the series. The flag `window-verdict-alerts` stays off until then.
- Argo must sync `infra/window-verdicts/<environment>` into namespace `observability`. The repository has no Argo Application for that path yet. That Application is [#3486](https://github.com/corekraft/kore/issues/3486), owned by the operator portal and GitOps product, and it starts behind a flag that is off. Until it lands, a committed file has no effect.
- An empty `.gitkeep` is committed under `infra/window-verdicts/<environment>/` for each overlay environment (`local`, `managed-example`, `vps`), so the path exists when the Application lands and Argo does not report a missing path.
- The signals-alerts contract spec (`tools/kore/integration/contracts/signals-alerts/window-verdict-configmap.spec.ts`), `CAPABILITIES.md` and a dated refinement of ADR 0177 must name the token. They are filed as [#3485](https://github.com/corekraft/kore/issues/3485) (product-signals-alerts) and this PR does not edit them. The rule accepts the name with or without the token, so neither waits on the other.
- ADR 0194's tailnet block is not reversed, and ADR 0147's "who may change prod" is not refined: the writer does not touch production.
- The judge's wiring to call the writer belongs to #1524, which is blocked by #1571. This ADR builds only the writer and its store port.
