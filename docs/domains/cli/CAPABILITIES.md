---
status: active
summary: The capabilities the Kore CLI offers, each with its status written by harness capability status from its evidence, its flag or the reason it has none, the products it serves and its items.
last-verified: 2026-11-29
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
  ]
---

# Kore CLI capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

None of the four has a flag. Each is older than flags or a read-only check,
and none changes what a cluster runs by itself. None has a `shape:impl` item,
so the status command does not count any as `built` yet, though each is built
and runs today.

## kore-command

One Node.js executable in TypeScript under `tools/kore`, with no runtime
dependency. It reads the repository's catalogs, overlays and records as
JSON-compatible YAML with Node's own JSON parser, and it composes k3d, Helm,
kubectl, OpenTofu and the controllers without taking over their reconciliation.

- **Decided by**
  [ADR 0001](../../decisions/0001-kore-typescript-cli.md#decision) (accepted)
  and platform-wide
  [ADR 0002](../../decisions/0002-tool-responsibility-boundaries.md#decision)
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
  [ADR 0012](../../decisions/0012-environment-overlays-hold-provider-specifics.md#decision)
  (accepted), refined by
  [ADR 0021](../../decisions/0021-render-redaction-and-portability-rendering.md#decision)
  (accepted, the catalog engine's), which renders charts for the check.
- **Flag:** none. A read-only check over rendered manifests.
- **Products:** the Kore CLI itself; Golden-path app kit, whose charts must
  stay provider-neutral ([AGENTS.md](../../../AGENTS.md#platform), Applications
  stay provider-neutral).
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
  [ADR 0036](../../decisions/0036-rollout-feasibility-and-container-smoke.md#decision)
  (accepted).
- **Flag:** none. An opt-in offline check; it never touches a cluster.
- **Products:** the Kore CLI itself; Platform releases, whose rollouts it
  checks before they reach a node.
- **Items:** none filed; it was built with ADR 0036.
- **Environments:** none.

## container-smoke-check

An opt-in spec (`npm run test:container-smoke`) runs each container of a
kore-owned local chart under docker by digest, read-only, and requires it to
stay up about five seconds with no `address already in use` or fatal log line.

- **Decided by**
  [ADR 0036](../../decisions/0036-rollout-feasibility-and-container-smoke.md#decision)
  (accepted).
- **Flag:** none. An opt-in check under local docker; it never touches a
  cluster.
- **Products:** the Kore CLI itself; Platform releases, whose charts' images it
  runs before first live contact.
- **Items:** none filed; it was built with ADR 0036.
- **Environments:** none.

## Not yet a capability

Each is built and serves an AGENTS.md rule, but no accepted ADR decides it, so
the status command would refuse it. #2522 asks for the decision; once it closes,
each is added with `flag: none`, `decided-by` naming the new ADR and #2522
among its items.

- **`command-table`**: one table names every command and which actions mutate;
  usage text and the operator guide stay in step with it.
- **`structured-output`**: a command that reports state prints JSON with
  `--json`.
- **`named-context-mutation`**: a mutating action needs `--environment`, and
  every kubectl and Helm call names the overlay's configured context.
- **`environment-lock`**: one mutation at a time per environment.
- **`operation-journal`**: every mutating operation appended to the
  environment's journal, redacted, and read back by `kore journal`.
- **`injectable-runner`**: every external process through one runner, with a
  watchdog, a kubectl request timeout and a bounded retry of transient
  mutations.
- **`doctor`**: `kore doctor` reports prerequisites read-only, each with its
  fix.
