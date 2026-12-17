---
status: accepted
summary: An app's read-only view of its own app flag outcomes is the platform-written record in git; v1 has no run-time file beside the mounted flag state, no outcome resource in the Kubernetes API and no query service.
date: 2026-11-28
last-verified: 2026-12-09
---

# ADR 0213: An app reads its own flag outcomes from the git record

Source: [Spike: choose how an app reads its own outcomes, read-only](https://github.com/corekraft/kore/issues/1566) and the owner's answer 2 on [Platform v1, concept 8: Observability as the evidence for activation](https://github.com/corekraft/kore/issues/1486) (2026-11-20), under the spec [Spec: platform v1 observability as the evidence for app flag activation](https://github.com/corekraft/kore/issues/1510); [`infra/plans/15-next-horizon.md` § Step 2](../../../../infra/plans/15-next-horizon.md#step-2-organization-and-service-platform-apis) for the service platform APIs. The owner's answer on the decision [Decision: Accept "An app reads its own flag outcomes from the git record" as the answer to spike #1566](https://github.com/corekraft/kore/issues/3231) chose the narrowed form on 2026-12-06.

Refines: ["The platform turns an app flag on from evidence it collected itself", The platform turns an app flag on from evidence it collected itself](../../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md), which leaves open whether the app's read-only view of its outcomes becomes a platform application primitive, and ["An app declares its flags and the platform holds their state", An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md), whose mounted flag state this view sits beside. It refines rather than supersedes both: v1 leaves the flag ConfigMap and its keys as [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) decides them.

## Context

The owner settled on [Platform v1, concept 8](https://github.com/corekraft/kore/issues/1486) that the platform owns the app flag outcome and its
validation, and that an app gets a read-only view of its own outcomes. Deciding
that an app is safe stays the platform's job. Three ways to give that view were
open: an outcome resource the platform writes and the app reads, a rendered
file mounted like the flag state, or a read-only query.

The view has to satisfy one owner per resource (AGENTS.md) and give the app no
write path to its own verdict. What exists today:

- **The outcome record.** The platform's writer puts each activation window in
  `infra/app-outcomes/<environment>/<flag>/<start>_<end>.json` in this
  repository (the path is `APP_OUTCOMES_DIR` in `tools/harness/src/flag/app-window-record.ts`).
  The directory does not yet exist on main: the writer, [Write the app flag outcome, append-only, with its evidence](https://github.com/corekraft/kore/issues/1522), is the source of the records, and the activation command, [Turn an app flag on from an activation window, by a git change](https://github.com/corekraft/kore/issues/1524), writes them. A record is append-only, validated on read, and written only through that tool. A flag name carries its service's prefix, and the record names the app.
- **The app's reach.** An app's repository holds source and declarations, never
  manifests ([An app is a service with a two-file record in Kore and its source in its own repository](../../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md)). Its only change to this repository is the platform's
  bump, which touches digests alone ([The platform bumps the app record and the judge merges it dark](../../app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md)). The workload's ServiceAccount
  sets `automountServiceAccountToken: false` and has no Role, so a pod has no
  Kubernetes API credential. Several services share one suborg namespace
  ([A suborg is the namespace, quota and trust boundary of its services](../../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md)).
- **The Service composition** renders a Namespace, an AuthorizationPolicy and a
  NetworkPolicy. It has no outcome kind, and nothing in the cluster writes
  status for an app.
- **Flag state at run time** is partly built. The golden-path workload chart
  renders a ConfigMap `<service>-flags` holding `flags.json` and mounts it as
  the directory `/etc/kore/flags` in the BFF ([feat(chart): mount the service's flags as a ConfigMap in the golden-path BFF](https://github.com/corekraft/kore/pull/3085), merged). Still open: the
  platform-written state file that feeds it, and its validation. [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)
  decides that file, and [Per-app flag state and the mounted flags ConfigMap](https://github.com/corekraft/kore/issues/1571) builds it. Argo CD hands the workload
  chart its platform-written files as Helm values files and ignores a missing
  one ([An app is a service with a two-file record in Kore and its source in its own repository](../../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md)). Helm cannot read a directory outside the chart.
- **In v1 the judge is the delivery loop on the delivery host.** It writes flag
  state and the outcome as one git change. No in-cluster controller exists
  ([The platform turns an app flag on from evidence it collected itself](../../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)).

## Decision

- **The record in git is the view.** An app's author reads that app's records
  under `infra/app-outcomes/`, and finds them by the service prefix in the flag
  name. The repository is public, so the author reads the records the way anyone
  reads it: no grant is needed, and other services' records are visible in the
  same way. The view is not scoped per app, and it needs no change to the app: the
  records are platform-written, append-only and validated, and the app cannot
  write to this repository. A command or a Backstage page that lists them is
  presentation and can come later. It is not part of this decision.
- **v1 has no run-time file.** The flag ConfigMap keeps only `flags.json`, and
  the golden-path workload chart renders nothing new for outcomes. A run-time view
  (a second key beside `flags.json`, projected from the records) is not in v1. A
  later decision takes it up, triggered by a story that names the running app,
  such as a BFF that shows why a flag is on, off or blocked. Its options are the
  table below.
- **The view is never an input.** The judge, `findProof` and the flag audit
  read the records in git, never a mounted file or anything an app reports
  about it.
- **No outcome resource in the Kubernetes API in v1.** An outcome CRD would
  need the app's pod to carry an API token, and that token is a credential the
  pod does not have today. Kubernetes RBAC cannot narrow a Role in a shared
  suborg namespace to one service's objects except by listing their names. It
  would also add an in-cluster writer or a second Argo CD source beside the
  git record that already owns the data.
- **No outcome query service in v1.** A service that answers queries would be a
  runtime platform dependency the app must reach and authenticate to. ["Live proof gates activation, not merge", Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md) rules that out for flag state, for the same reasons. Reading this
  repository over the network from a pod would add egress to the forge,
  couple the app to the repository's layout, and give no per-app scoping.
- **No capability request is filed.** For v1, App flags, the golden-path app kit
  and Evidence and activation need no change for outcomes. No issue is filed for
  the run-time key.

### Options checked

The rendered-file row is the option a later decision would take up. v1 does not take it.

| Option                                                    | One owner                                                                                                                 | What an app could change                                                                                                                                                | Existing primitives                                                                                                                 | Smallest change                                                                                                                                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Outcome resource (CRD) the platform writes, the app reads | Yes, if one writer (Argo CD from git, or a controller) owns it. A controller is a second owner of data git already holds. | Nothing, if its Role is read-only. But the pod gains an API token, and in a shared suborg namespace a read Role reaches other services' outcomes unless it lists names. | None: no outcome kind, no Role, and no token in the pod.                                                                            | A CRD in `platform-apis`, a writer (an Argo CD source over the outcomes or a controller), a Role and RoleBinding per service, token automount turned on, and an API client in the templates. |
| Rendered file mounted like the flag state                 | Yes: the workload chart under Argo CD owns the ConfigMap, and the platform's writer owns the file it renders from.        | Nothing. ConfigMap volumes mount read-only, the pod has no API credential, the source is in this repository, and the platform never reads the file back.                | The mechanism, decided in [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) and being built by [Per-app flag state and the mounted flags ConfigMap](https://github.com/corekraft/kore/issues/1571): a ConfigMap mounted as a directory and a platform-written values file. | One key in the flag ConfigMap, and a latest-per-flag projection written by the outcome writer into a values file the Application reads.                                                      |
| Read-only query                                           | Yes, if one service answers. Reading git directly has no owner in the cluster.                                            | Nothing through a GET-only API, but the read path needs its own authentication by mesh identity. Through git, it can read every app's outcomes.                         | For people, already supported: the records in git. For a pod, nothing.                                                              | A new service with a route, an authorization policy per caller identity, and a client. For git from a pod, egress to the forge and a reader of the layout.                                   |

## Consequences

- Nothing new is built for people or pods in v1. The records in git are the
  view, and the activation command writes them. No chart, ConfigMap or Argo CD
  change follows from this decision.
- The cost of this narrowing is real: the BFF ([Kotlin BFF template reads flags from the mounted file](https://github.com/corekraft/kore/issues/1572)) and the frontend ([Static frontend template reads flags through its BFF](https://github.com/corekraft/kore/issues/1573)) read only `flags.json` in v1, so they cannot show why a flag is on, off or blocked. An author who wants that view reads the records in git.
- The deferred run-time key would add one Argo CD sync per outcome window. Each sync runs the workload's migration hook again ([The platform turns an app flag on from evidence it collected itself](../../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md), and [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)). That sync is the cost that defers the key.
- A later decision that brings the run-time view back must weigh three things. Two separate reads of a flag file and an outcome file are not one snapshot, so an app that needs both consistent must read them from one resolved snapshot of the mounted directory. A file that holds only the latest outcome per flag may differ from the outcome that turned a flag on. And an outcome resource stays possible later, if an in-cluster judge arrives; it would replace a projection as an expand-contract, and its RBAC scoping must be solved first.
- The records already answer the author's view in v1 without any new build. The record path is set in code today, and the first records appear when the activation command writes them.

## Refinement 2026-12-16: the flag service replaces the run-time file for staged flags

Source: the owner's words "it should be api driven.. maybe even db tables like an actual service". [Feature flagging is a service with an API and database tables](0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md) sets the design.

This refinement replaces these lines of this ADR for staged flags:

- "The record in git is the view". The stage record and the history of a staged flag live in the tables `stage_records` and `changes`. The service read call and the history call are the view.
- "v1 has no run-time file. The flag ConfigMap keeps only `flags.json`". An app reads the state through OFREP.
- "No outcome query service in v1". The flag service is that query service.

For boolean flags and platform flags, the outcome stays in the git record until the contract step of each flag. The activation command still writes it.
