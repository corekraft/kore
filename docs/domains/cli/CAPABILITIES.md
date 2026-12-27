---
status: active
summary: The capabilities the Kore CLI offers, each with its status written by harness capability status from its evidence, its flag or the reason it has none, the products it serves and its items.
last-verified: 2026-12-20
capabilities:
  [
    {
      id: kore-command,
      title: One kore command that coordinates upstream tools,
      status: decided,
      flag: none,
      flag-reason: Older than flags; it is the command every flag's code runs in and changes nothing a cluster runs by itself,
      products: [cli, local-environment, catalog-engine],
      items: [2522],
      decided-by: [1, 2],
      environments: {},
    },
    {
      id: portability-check,
      title: Provider names in application manifests are flagged before any deploy,
      status: decided,
      flag: none,
      flag-reason: A read-only check over rendered manifests; it changes nothing a cluster runs,
      products: [cli, golden-path],
      items: [313],
      decided-by: [12, 21],
      environments: {},
    },
    {
      id: rollout-feasibility-check,
      title: Workloads that cannot roll out or drain on the declared node count are flagged before live contact,
      status: decided,
      flag: none,
      flag-reason: An opt-in offline check over rendered charts; it changes nothing a cluster runs,
      products: [cli, platform-releases],
      items: [],
      decided-by: [36],
      environments: {},
    },
    {
      id: container-smoke-check,
      title: Each kore-owned chart's pinned image is run under docker and must stay up,
      status: decided,
      flag: none,
      flag-reason: An opt-in check under local docker; it changes nothing a cluster runs,
      products: [cli, platform-releases],
      items: [],
      decided-by: [36],
      environments: {},
    },
    {
      id: command-table,
      title: Every command is named in one table that says which of its actions mutate,
      status: decided,
      flag: none,
      flag-reason: Older than flags; it orders the command table and changes nothing a cluster runs by itself,
      products: [cli],
      items: [2522],
      decided-by: [238],
      environments: {},
    },
    {
      id: structured-output,
      title: A command that reports state prints JSON when it is given --json,
      status: decided,
      flag: none,
      flag-reason: Older than flags; it changes only how a report is printed,
      products: [cli],
      items: [2522],
      decided-by: [238],
      environments: {},
    },
    {
      id: named-context-mutation,
      title: A mutating action names its environment and its configured context,
      status: decided,
      flag: none,
      flag-reason: Older than flags; it refuses a mutation with no environment and changes nothing a cluster runs by itself,
      products: [cli],
      items: [2522],
      decided-by: [238],
      environments: {},
    },
    {
      id: environment-lock,
      title: One mutation at a time per cluster and a live holder is named,
      status: decided,
      flag: none,
      flag-reason: Older than flags; it orders mutations and changes nothing a cluster runs by itself,
      products: [cli, local-environment],
      items: [2522],
      decided-by: [238],
      environments: {},
    },
    {
      id: operation-journal,
      title: Every mutating operation is journaled with secrets redacted and kore journal reads it back,
      status: decided,
      flag: none,
      flag-reason: Older than flags; it records operations and changes nothing a cluster runs by itself,
      products: [cli],
      items: [2522],
      decided-by: [238],
      environments: {},
    },
    {
      id: injectable-runner,
      title: External tool calls go through one injectable runner so commands run without a cluster,
      status: decided,
      flag: none,
      flag-reason: Older than flags; it is the seam external calls pass through and changes nothing a cluster runs by itself,
      products: [cli, catalog-engine],
      items: [2522],
      decided-by: [238],
      environments: {},
    },
    {
      id: doctor,
      title: kore doctor reports the host's and the environment's prerequisites read-only,
      status: decided,
      flag: none,
      flag-reason: A read-only report; it changes nothing a cluster runs by itself,
      products: [cli, local-environment],
      items: [2522],
      decided-by: [238],
      environments: {},
    },
    {
      id: yaml-records,
      title: The registration readers read a Service record as block-style YAML through the pinned yaml package,
      status: decided,
      flag: none,
      flag-reason: A read of a repository record that changes nothing a cluster runs by itself,
      products: [cli],
      items: [],
      decided-by: [321],
      environments: {},
    },
    {
      id: login,
      title: "the device authorization grant of kore login, with the client kore-cli and no secret, is built dark behind the flag kore-login",
      status: decided,
      flag: kore-login,
      products: [cli],
      items: [7804],
      decided-by: [325],
      environments: {},
    },
  ]
---

# Kore CLI capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

Twelve of the thirteen have no flag. Each is older than flags or a read-only
check, and none changes what a cluster runs by itself. `login` is dark: its
flag `kore-login` is off in every environment overlay. None has a `shape:impl`
item, so the status command does not count any as `built` yet; each of the
twelve is built and runs today.

## kore-command

One Node.js executable in TypeScript under `tools/kore`, with no runtime
dependency. It reads the repository's catalogs, overlays and records as
JSON-compatible YAML with Node's own JSON parser, and it composes k3d, Helm,
kubectl, OpenTofu and the controllers without taking over their reconciliation.

- **Decided by**
  [Implement `kore` as a Node.js TypeScript executable](decisions/0001-kore-typescript-cli.md#decision) (accepted)
  and platform-wide
  [Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md#decision)
  (accepted): "`kore` composes these tools and never takes over their
  concerns."
- **Flag:** none. Older than flags; it is the command every flag's code runs
  in.
- **Products:** the Kore CLI itself; Local environment, which names `cli` in
  the context map's Who asks whom for the commands `kore local` runs in; the
  catalog engine, whose `platform up` and `status` run in it.
- **Items:** #2522, the decision that would record the command's built
  mechanics (the command table, output, contexts, lock, journal, runner and
  doctor) as capabilities of their own.
- **Environments:** none activated; a `flag: none` capability has no
  activation.

## portability-check

`kore validate` renders each application chart with an environment's values
and flags a provider name (k3d, k3s, local-path, a cloud's name) in an
application manifest, with the fix: move it into the environment overlay.

- **Decided by** platform-wide
  [Keep provider specifics in environment overlays](../../decisions/0012-environment-overlays-hold-provider-specifics.md#decision)
  (accepted), refined by
  [Render for portability and redact rendered output](../catalog-engine/decisions/0021-render-redaction-and-portability-rendering.md#decision)
  (accepted, the catalog engine's), which renders charts for the check.
- **Flag:** none. A read-only check over rendered manifests.
- **Products:** the Kore CLI itself; Golden-path app kit, whose charts must
  stay provider-neutral ([Platform principles](../../principles/platform/README.md), Applications
  use open standards).
- **Items:** #313, which made the check match k3d, k3s and local-path names. It
  carries no shape label.
- **Environments:** none.

## rollout-feasibility-check

An opt-in spec (`npm run test:upstream-charts`) renders every chart component
with the environment's values and flags a workload whose peak pod count cannot
fit the overlay's declared node count while its pods need their own node, a
DaemonSet that surges onto a `hostPort`, and a disruption budget that covers
every replica.

- **Decided by**
  [Rollout feasibility and container smoke before live contact](decisions/0036-rollout-feasibility-and-container-smoke.md#decision)
  (accepted).
- **Flag:** none. An opt-in offline check; it never touches a cluster.
- **Products:** the Kore CLI itself; Platform releases, whose rollouts it
  checks before they reach a node.
- **Items:** none filed; it was built with [Rollout feasibility and container smoke before live contact](decisions/0036-rollout-feasibility-and-container-smoke.md).
- **Environments:** none.

## container-smoke-check

An opt-in spec (`npm run test:container-smoke`) runs each container of a
kore-owned local chart under docker by digest, read-only, and requires it to
stay up about five seconds with no `address already in use` or fatal log line.

- **Decided by**
  [Rollout feasibility and container smoke before live contact](decisions/0036-rollout-feasibility-and-container-smoke.md#decision)
  (accepted).
- **Flag:** none. An opt-in check under local docker; it never touches a
  cluster.
- **Products:** the Kore CLI itself; Platform releases, whose charts' images it
  runs before first live contact.
- **Items:** none filed; it was built with [Rollout feasibility and container smoke before live contact](decisions/0036-rollout-feasibility-and-container-smoke.md).
- **Environments:** none.

## command-table

Every command is one entry in one table, and the entry names the actions that
mutate. An action the entry does not list is refused before any lock or journal
entry is written.

- **Decided by** [The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md)
  (accepted).
- **Flag:** none. Older than flags; it orders the command table.
- **Products:** the Kore CLI itself.
- **Items:** [Decide the Kore CLI's built capabilities: command table, output, contexts, lock, journal, runner and doctor](https://github.com/corekraft/kore/issues/2522).
- **Environments:** none.

## structured-output

A command that reports state prints one JSON value when it is given `--json`,
in place of its text.

- **Decided by** [The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md)
  (accepted).
- **Flag:** none. It changes only how a report prints.
- **Products:** the Kore CLI itself.
- **Items:** [Decide the Kore CLI's built capabilities: command table, output, contexts, lock, journal, runner and doctor](https://github.com/corekraft/kore/issues/2522).
- **Environments:** none.

## named-context-mutation

A mutating action needs `--environment`, and the command is refused without it.
The mutation runs under that environment's lock, and its journal entry records
the overlay's configured kube context.

- **Decided by** [The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md)
  (accepted).
- **Flag:** none. It refuses a mutation with no environment and changes nothing
  a cluster runs by itself.
- **Products:** the Kore CLI itself.
- **Items:** [Decide the Kore CLI's built capabilities: command table, output, contexts, lock, journal, runner and doctor](https://github.com/corekraft/kore/issues/2522).
- **Environments:** none.

## environment-lock

One mutation at a time per cluster. A mutation takes the lock keyed by the
cluster name, waits for a live holder, and then refuses, naming the holder. An
environment with no cluster is keyed by its own name. The wait and the refusal
are decided by [Worktrees sharing a cluster share its locks, tags and forward](../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md).

- **Decided by** [The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md)
  (accepted), which cites that record and does not restate it.
- **Flag:** none. Older than flags; it orders mutations.
- **Products:** the Kore CLI itself; Local environment, whose cluster shares the
  lock.
- **Items:** [Decide the Kore CLI's built capabilities: command table, output, contexts, lock, journal, runner and doctor](https://github.com/corekraft/kore/issues/2522).
- **Environments:** none.

## operation-journal

Each mutating operation is appended to the environment's journal, with
secret-looking arguments redacted. `kore journal` reads it back, and an
operation that started and never ended reads as interrupted.

- **Decided by** [The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md)
  (accepted).
- **Flag:** none. It records operations and changes nothing a cluster runs by
  itself.
- **Products:** the Kore CLI itself.
- **Items:** [Decide the Kore CLI's built capabilities: command table, output, contexts, lock, journal, runner and doctor](https://github.com/corekraft/kore/issues/2522).
- **Environments:** none.

## injectable-runner

A command runs its external tools through one runner interface, so a unit test
can run it with a fake runner and start no process. Transient kubectl mutations
are retried in that layer, as [Restart readiness and transient kubectl retry](../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md)
decides. The runner's watchdog and the recovery of a dead owner's lock are not
decided here.

- **Decided by** [The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md)
  (accepted).
- **Flag:** none. It is the seam external calls pass through and changes nothing
  a cluster runs by itself.
- **Products:** the Kore CLI itself; the catalog engine, whose retry runs in it.
- **Items:** [Decide the Kore CLI's built capabilities: command table, output, contexts, lock, journal, runner and doctor](https://github.com/corekraft/kore/issues/2522).
- **Environments:** none.

## doctor

`kore doctor` reports the host's tools and the environment's prerequisites and
run-time values. It is read-only: each check reads a version or a listing, and
it exits 1 when a check fails.

- **Decided by** [The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md)
  (accepted).
- **Flag:** none. A read-only report; it changes nothing a cluster runs by
  itself.
- **Products:** the Kore CLI itself; Local environment, whose prerequisites it
  reports.
- **Items:** [Decide the Kore CLI's built capabilities: command table, output, contexts, lock, journal, runner and doctor](https://github.com/corekraft/kore/issues/2522).
- **Environments:** none.

## yaml-records

The registration readers read a Service record as block-style YAML. The `yaml`
package is pinned at 2.9.1 and loads only when a record is parsed, so the
kore-backup entry starts without it. The attachment request reader and the
golden-path readers of the database claims, the undercurrent record and the app
migrations still parse Service records as JSON.

- **Decided by** [The Service records are read as block-style YAML through one pinned module](decisions/0321-the-service-records-are-read-as-block-style-yaml-through-one-pinned-module.md)
  (accepted).
- **Flag:** none. A read of a repository record that changes nothing a cluster
  runs by itself.
- **Products:** the Kore CLI itself.
- **Items:** none yet.
- **Environments:** none.

## login

The device authorization grant that `kore login` will run, with the client
`kore-cli` and no secret, is in `tools/kore/src/cli/login-device-grant.ts`. It
asks the issuer for a device code, polls until the person approves, and refuses
on denial or expiry. No command calls it yet: the command, and its refusal while
the flag is off, come in a later part.

- **Decided by** [The Kore CLI logs a person in with the device authorization grant and a public client](decisions/0325-the-kore-cli-logs-a-person-in-with-the-device-authorization-grant-and-a-public-client.md#decision),
  which records the owner-main decision on the deploy gate issue.
- **Flag:** `kore-login`, dark. It is off in every environment overlay, and no
  code reads it yet.
- **Products:** the Kore CLI itself.
- **Items:** [Capability request: kore login starts the device authorization grant and gives the deploy gate a short-lived token](https://github.com/corekraft/kore/issues/7804).
- **Environments:** none activated.
