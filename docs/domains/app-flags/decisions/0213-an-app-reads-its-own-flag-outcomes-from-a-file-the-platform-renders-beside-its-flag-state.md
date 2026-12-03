---
status: proposed
summary: An app's read-only view of its own app flag outcomes is the platform-written record in git for people and, at run time, a platform-rendered file beside the mounted flag state; no outcome resource in the Kubernetes API and no query service in v1.
date: 2026-11-28
last-verified: 2026-12-03
---

# ADR 0213: An app reads its own flag outcomes from a file the platform renders beside its flag state

Source: spike [#1566](https://github.com/corekraft/kore/issues/1566) and the owner's answer 2 on [#1486](https://github.com/corekraft/kore/issues/1486) (2026-11-20), under the spec [#1510](https://github.com/corekraft/kore/issues/1510); [`infra/plans/15-next-horizon.md` § Step 2](../../../../infra/plans/15-next-horizon.md#step-2-organization-and-service-platform-apis) for the service platform APIs

Refines: [ADR 0174](../../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md), which leaves open whether the app's read-only view of its outcomes becomes a platform application primitive, and [ADR 0169](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md), whose mounted flag state this view sits beside

## Context

The owner settled on #1486 that the platform owns the app flag outcome and its
validation, and that an app gets a read-only view of its own outcomes. Deciding
that an app is safe stays the platform's job. Three ways to give that view were
open: an outcome resource the platform writes and the app reads, a rendered
file mounted like the flag state, or a read-only query.

The view has to satisfy one owner per resource (AGENTS.md) and give the app no
write path to its own verdict. What exists today:

- **The outcome record.** The platform's writer puts each activation window in
  `infra/app-outcomes/<environment>/<flag>/<start>_<end>.json` in this
  repository (#1522). It is append-only, validated on read, and written only
  through that tool. A flag name carries its service's prefix, and the record
  names the app.
- **The app's reach.** An app's repository holds source and declarations, never
  manifests (ADR 0166). Its only change to this repository is the platform's
  bump, which touches digests alone (ADR 0172). The workload's ServiceAccount
  sets `automountServiceAccountToken: false` and has no Role, so a pod has no
  Kubernetes API credential. Several services share one suborg namespace
  (ADR 0165).
- **The Service composition** renders a Namespace, an AuthorizationPolicy and a
  NetworkPolicy. It has no outcome kind, and nothing in the cluster writes
  status for an app.
- **Flag state at run time** is partly built. The golden-path workload chart
  renders a ConfigMap `<service>-flags` holding `flags.json` and mounts it as
  the directory `/etc/kore/flags` in the BFF (#3085, merged). Still open: the
  platform-written state file that feeds it, and its validation. ADR 0169
  decides that file, and #1571 builds it (open). Argo CD hands the workload
  chart its platform-written files as Helm values files and ignores a missing
  one (ADR 0166). Helm cannot read a directory outside the chart.
- **In v1 the judge is the delivery loop on the delivery host.** It writes flag
  state and the outcome as one git change. No in-cluster controller exists
  (ADR 0174).

## Decision

- **The record in git is the view for people.** An app's author reads that
  app's records under the outcome directory. This needs no change: the
  records are platform-written, append-only and validated, and the app cannot
  write to this repository. A command or a Backstage page that lists them is
  presentation and can come later. It is not part of this decision.
- **At run time the platform renders a file beside the flag state.** The flag
  ConfigMap gains a second key, `outcomes.json`, mounted in the same directory
  as `flags.json` (`/etc/kore/flags`). It holds the latest outcome of each of
  the app's own flags in that environment: result, window, evidence set,
  summary and the repository path of the full record. It never holds another
  app's outcomes. In v1 it holds platform-window outcomes only: a live-run or
  owner-waiver outcome ([ADR 0127](../../evidence-activation/decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md),
  [ADR 0174](../../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md))
  stays in the record in git and is not projected until a later decision says
  so. The app reads the file as it reads `flags.json`. A missing or malformed
  file reads as no outcomes, never as an error.
- **The projection is the platform's.** The command that writes an outcome
  record also writes the latest-per-flag projection into a platform-written
  values file that the app's Application already reads. That is the flag-state
  file or a sibling of it, missing ignored, and the build ticket chooses which.
  Records stay append-only. The projection is rewritten in place and is never
  the source: when the two disagree, the record wins, and the projection is
  rebuilt from the records.
- **The view is never an input.** The judge, `findProof` and the flag audit
  read the records in git, never the mounted file or anything an app reports
  about it.
- **The capability requests.** The App flags charter offers no run-time view
  of outcomes today, so this decision is a capability request against it, for
  the outcome file beside `flags.json`, with the same mount and read-only rules
  as ADR 0169. The requester is Evidence and activation (#1524), whose outcome
  writer writes the projection that the file renders. The chart change is not
  App flags' work: the flag ConfigMap is rendered by
  `infra/charts/golden-path-workload/templates/workload.yaml`, which Golden-path
  app kit owns. Adding `outcomes.json` beside `flags.json` there is a request
  against that kit, as #2494 is for the mount. The app-side readers are
  Golden-path app kit's BFF (#1572, which reads the mounted file) and its
  frontend (#1573, which reads through the BFF). Neither request is filed as an
  issue yet.
- **No outcome resource in the Kubernetes API in v1.** An outcome CRD would
  need the app's pod to carry an API token, and that token is a credential the
  pod does not have today. Kubernetes RBAC cannot narrow a Role in a shared
  suborg namespace to one service's objects except by listing their names. It
  would also add an in-cluster writer or a second Argo CD source beside the
  git record that already owns the data.
- **No outcome query service in v1.** A service that answers queries would be a
  runtime platform dependency the app must reach and authenticate to. ADR 0077
  rules that out for flag state, for the same reasons. Reading this
  repository over the network from a pod would add egress to the forge,
  couple the app to the repository's layout, and give no per-app scoping.

### Options checked

| Option                                                    | One owner                                                                                                                 | What an app could change                                                                                                                                                | Existing primitives                                                                                                                 | Smallest change                                                                                                                                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Outcome resource (CRD) the platform writes, the app reads | Yes, if one writer (Argo CD from git, or a controller) owns it. A controller is a second owner of data git already holds. | Nothing, if its Role is read-only. But the pod gains an API token, and in a shared suborg namespace a read Role reaches other services' outcomes unless it lists names. | None: no outcome kind, no Role, and no token in the pod.                                                                            | A CRD in `platform-apis`, a writer (an Argo CD source over the outcomes or a controller), a Role and RoleBinding per service, token automount turned on, and an API client in the templates. |
| Rendered file mounted like the flag state                 | Yes: the workload chart under Argo CD owns the ConfigMap, and the platform's writer owns the file it renders from.        | Nothing. ConfigMap volumes mount read-only, the pod has no API credential, the source is in this repository, and the platform never reads the file back.                | The mechanism, decided in ADR 0169 and being built in #1571: a ConfigMap mounted as a directory and a platform-written values file. | One key in the flag ConfigMap, and a latest-per-flag projection written by the outcome writer into a values file the Application reads.                                                      |
| Read-only query                                           | Yes, if one service answers. Reading git directly has no owner in the cluster.                                            | Nothing through a GET-only API, but the read path needs its own authentication by mesh identity. Through git, it can read every app's outcomes.                         | For people, already supported: the records in git. For a pod, nothing.                                                              | A new service with a route, an authorization policy per caller identity, and a client. For git from a pod, egress to the forge and a reader of the layout.                                   |

## Consequences

- Nothing new is built for people: the records in git already exist (#1522).
  The run-time key waits on #1571, the state file and its validation, and is an
  additive change to the flag ConfigMap that #3085 already renders: an expand
  only.
- For the activating sync of a platform-window activation, the mounted volume
  never holds the flag on without the outcome that turned it on. The activation
  command writes both in one git change, Argo CD syncs one ConfigMap, and the
  kubelet swaps a ConfigMap volume's keys in one update, so `flags.json` and
  `outcomes.json` change together in the mount. That is all the guarantee
  covers. Two separate reads of the two files are not one snapshot: an app that
  reads `outcomes.json` and then `flags.json` across the swap can see the old
  outcome with the new flag. An app that needs the two consistent must read
  both from one resolved snapshot of the mounted directory. Later syncs,
  live-run and owner-waiver outcomes (which v1 does not project), and later
  windows of the same flag are outside it: the file then holds the latest
  outcome, which may differ from the one that turned the flag on.
- Like a flag flip, each new outcome is an Argo CD sync of the app, so the
  workload's migration hook runs again (ADR 0169). Each window adds one
  sync.
- The file holds only the latest outcome per flag, so it stays far below the
  ConfigMap size limit however long a flag's history grows. An app that wants
  more history follows the record path it names.
- An outcome resource stays possible later, if an in-cluster judge arrives. It
  would replace the projection as an expand-contract, and its RBAC scoping must
  be solved first.
- The owner decides, in the review of this ADR, whether v1 needs the run-time
  file at all, or only the records in git, since spec story 33 names the
  author, not the pod.
