---
status: active
summary: The Kore CLI is the one kore command that coordinates upstream tools; it owns the command table, argument parsing, output, the configured context, the mutation lock, the operation journal, the injectable runner, validation and doctor, and the checks it runs before live contact, while each domain owns its own commands.
last-verified: 2026-12-09
owns:
  [
    "docs/domains/cli/**",
    "tools/kore/src/cli/cli*",
    "tools/kore/src/cli/context*",
    "tools/kore/src/cli/output*",
    "tools/kore/src/cli/mutation*",
    "tools/kore/src/cli/flags*",
    "tools/kore/src/cli/usage*",
    "tools/kore/src/cli/commands.ts",
    "tools/kore/src/cli/commands.spec.ts",
    "tools/kore/src/cli/commands-read*",
    "tools/kore/src/cli/commands-login*",
    "tools/kore/src/cli/login*",
    "tools/kore/src/cli/commands-product*",
    "tools/kore/src/cli/index*",
    "tools/kore/src/diagnostics/**",
    "tools/kore/src/runtime/runner*",
    "tools/kore/src/runtime/journal*",
    "tools/kore/src/runtime/lock*",
    "tools/kore/src/runtime/processes*",
    "tools/kore/src/runtime/retry*",
    "tools/kore/src/runtime/request-timeout*",
    "tools/kore/src/runtime/watchdog*",
    "tools/kore/src/config/validate*",
    "tools/kore/src/config/schema-subset*",
    "tools/kore/src/config/overlay-*",
    "tools/kore/src/config/environment-errors*",
    "tools/kore/src/platform/rollout-feasibility*",
    "tools/kore/src/platform/container-smoke*",
    "tools/kore/integration/cli/**",
    "tools/kore/src/cli/readme-commands.spec.ts",
    "tools/kore/integration/cli-dispatch-*",
    "tools/kore/integration/journal.spec.ts",
    "tools/kore/integration/mutation.spec.ts",
    "tools/kore/integration/diagnostics/doctor-*",
    "tools/kore/integration/diagnostics/portability-*",
    "tools/kore/integration/diagnostics/operations-docs.spec.ts",
    "tools/kore/integration/runtime/runner*",
    "tools/kore/integration/runtime/lock*",
    "tools/kore/integration/runtime/processes.spec.ts",
    "tools/kore/integration/platform/rollout-upstream.spec.ts",
    "tools/kore/integration/platform/container-smoke.docker.spec.ts",
    "tools/*/integration/contracts/cli/**",
  ]
---

# Kore CLI

An operator, a developer or an agent drives the platform through one command,
`kore`. The Kore CLI is the domain that makes that command: it parses the
arguments, finds the command in one table, decides whether the action mutates,
validates the repository's desired state before anything touches a cluster,
names the environment and its configured context for every mutation, takes the
environment's lock, journals the operation, runs every external tool through one
injectable runner and prints the result, as text or as JSON. What a command
does is the domain's whose command it is; how every command runs is this one's.

It is a dormant domain: it has accepted ADRs and owned code but no item in the
owner's map, so it has no lane until the owner ranks it or one of its items
([Dormant domains](../dormant-domains.md)).

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

Each offer below that an accepted ADR decides is a capability in
[CAPABILITIES.md](CAPABILITIES.md), named by its id.

- **One `kore` command that coordinates upstream tools** (`kore-command`). A
  Node.js executable in TypeScript under `tools/kore`, with one runtime
  dependency, the pinned `yaml` package, which the registration readers use
  for Service records. It
  reads the repository's other catalogs, overlays and records as
  JSON-compatible YAML with Node's own JSON parser, and it composes k3d, Helm,
  kubectl, OpenTofu and the controllers without taking over what any of them
  reconciles
  ([Implement `kore` as a Node.js TypeScript executable](decisions/0001-kore-typescript-cli.md#decision),
  [Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md#decision)).
- **The portability check** (`portability-check`). `kore validate` renders each
  application chart with an environment's values and flags a provider name (k3d,
  k3s, local-path, a cloud's name) in an application manifest, so provider
  specifics stay in the environment overlay
  ([Keep provider specifics in environment overlays](../../decisions/0012-environment-overlays-hold-provider-specifics.md#decision),
  refined by
  [Render for portability and redact rendered output](../catalog-engine/decisions/0021-render-redaction-and-portability-rendering.md#decision);
  built by #313). The check skips a YAML comment only in a `.yaml` or `.yml` file below `infra/charts/*/upstream/`, because an upstream copy stays unchanged and a comment renders nothing; all other content is still scanned ([Upstream YAML comments are skipped and audiences are named by format](../catalog-engine/decisions/0408-upstream-yaml-comments-are-skipped-and-audiences-are-named-by-format.md)).
- **The rollout-feasibility check** (`rollout-feasibility-check`). An opt-in
  spec renders every chart component with the environment's values and flags a
  workload whose peak pod count cannot fit the overlay's declared node count
  while its pods need their own node, and a disruption budget that covers every
  replica
  ([Rollout feasibility and container smoke before live contact](decisions/0036-rollout-feasibility-and-container-smoke.md#decision)).
- **The container smoke check** (`container-smoke-check`). An opt-in spec runs
  each container of a kore-owned local chart under docker by digest, read-only,
  and requires it to stay up with no bind error or fatal log line
  ([Rollout feasibility and container smoke before live contact](decisions/0036-rollout-feasibility-and-container-smoke.md#decision)).

Seven of the built offers below are decided by [The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md)
(accepted), and each is a capability in [CAPABILITIES.md](CAPABILITIES.md).
That record states the promise each one makes. Validation before a mutation is
built and grounded in AGENTS.md rules, but it is not a capability yet.

- **The command table and usage.** One table names every command, the domain
  module that runs it and which of its actions mutate; the usage text and the
  operator guide stay in step with it.
- **Structured output.** A command that reports state prints JSON with
  `--json`.
- **A named environment and context for every mutation.** A mutating action
  needs `--environment`, and the mutation names the overlay's configured
  context, never the current one.
- **Validation before any mutation.** Every command loads the overlay and the
  catalog and validates them before it runs, and `kore validate` also checks
  the records and the cross-file rules.
- **One mutation at a time per cluster.** A mutation takes the lock keyed by
  the cluster name, waits for a live holder and then refuses naming it,
  recovers a lock whose owner is provably dead, and lets a nested kore call
  pass through.
- **The operation journal.** Every mutating operation is appended to the
  environment's journal, with secret-looking values redacted; `kore journal`
  reads it back, and an operation that started and never ended reads as
  interrupted.
- **One injectable runner.** Every external process runs through it, with a
  watchdog that ends a hung child, a request timeout on kubectl reads and a
  bounded retry of transient kubectl mutations, so every command is testable
  without a cluster.
- **Doctor.** `kore doctor` reports the host's tools, the environment's
  prerequisites and its run-time values, read-only, naming the fix where a
  check has one.

## What it does not offer

- **YAML outside the JSON-compatible subset, in records other than Service
  records.** Not offered today; it needs a change to the schema contract
  ([Implement `kore` as a Node.js TypeScript executable](decisions/0001-kore-typescript-cli.md#consequences)).
  The registration readers already read a Service record as block-style YAML
  ([The Service records are read as block-style YAML through one pinned module](decisions/0321-the-service-records-are-read-as-block-style-yaml-through-one-pinned-module.md)).
- **Its own reconciliation.** The CLI does not reconcile what Helm, OpenTofu,
  k3d or a controller owns; it calls them and waits on their readiness
  ([Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md#decision)).
- **Acting on the current kube context.** A mutation never falls back to the
  current context.
- **A daemon, a server or an interactive shell.** The CLI runs one command and
  exits. A long-running mode, an interactive prompt beyond a consent gate, or
  shell completion is not offered today; each would come as a filed capability
  request.
- **Commands loaded from outside the repository.** Every command is in the one
  table; a plugin mechanism is not offered today and would come as a filed
  capability request.
- **What a command converges.** Installing releases in order, waiting on
  readiness and resuming a partial run are the catalog engine's; each domain's
  command module and its rules are that domain's (see Next to other domains).

## Next to other domains

- **Every domain** owns its own commands: each `commands-*.ts` module in
  `tools/kore/src/cli/` stays with the domain whose command it is (the context
  map's Code line for `cli`). This domain owns the table that lists them,
  `commands-read.ts` (its own `doctor`, `validate` and `journal`), the mutation
  wrapper they run in, and the output they print. A rule `kore validate` checks,
  such as a hostname, a suborg quota or the release lock, is the domain's whose
  rule it is; this domain owns only running the checks before a mutation.
- **Catalog engine** owns what `platform up` and `status` converge and report,
  rendering and its redaction
  ([Render for portability and redact rendered output](../catalog-engine/decisions/0021-render-redaction-and-portability-rendering.md#decision)),
  and waiting for the API server
  ([Restart readiness and transient kubectl retry](../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md#decision)).
  The bounded retry of transient kubectl mutations that [Restart readiness and transient kubectl retry](../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md) decides runs in
  this domain's runner (`runtime/retry*`); the decision stays the engine's and
  this charter links it.
- **Local environment** owns `kore local` and the host locks and lease
  (`runtime/host-*`); a cluster shared by worktrees shares this domain's
  environment lock
  ([Worktrees sharing a cluster share its locks, tags and forward](../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
  It also owns the rules behind doctor's k3d tool and k3d-cluster checks; this
  domain only reports them read-only, each with its fix. It is the one product
  that names `cli` in Who asks whom.
- **Host and node** owns each overlay's declared `nodeCount`, the one node's
  capacity budget
  ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md#decision));
  the rollout-feasibility check reads that count and never sets it.
- **The golden-path workload's** flag-on feasibility check
  (`goldenPathFeasibility`, platform-wide
  [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md#decision),
  #1523) and its upstream spec are not claimed here; they judge one chart on
  the same count with the same rules.
- **Names and certificates** owns the rules behind doctor's registry name,
  run-time value and token Secret checks ([Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md), [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](../names-certificates/decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md) and [The platform domain is a run-time value and the repository holds a placeholder](../names-certificates/decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md)); this
  domain owns doctor and reports their findings read-only, each with its fix.
- **The live lock and the live specs' setup** (`runtime/live-*`) are not
  claimed here; they nest in this domain's environment lock.
- **Flag** means two things: here, a command-line option such as `--json`
  (_command-line flag_); everywhere else in the platform, a feature,
  environment or harness flag ([shared terms](../context-map.md#shared-terms)).
  **Lock** means two things: here, the environment lock a mutation holds;
  under chart locks and Images, a file of pinned versions or digests (_main
  chart lock_, _release lock_). Both pairs are proposed for the context map's
  [Terms with two meanings](../terms-with-two-meanings.md).

## Invariants

- **Coordinate, never reimplement.** The CLI composes upstream tools and never
  takes over their reconciliation
  ([Implement `kore` as a Node.js TypeScript executable](decisions/0001-kore-typescript-cli.md#decision),
  [Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md#decision)).
- **Config parses as JSON, except the Service records the registration readers
  check.** Catalogs, overlays and other records are JSON-compatible YAML, read
  with the built-in parser. The registration readers read a Service record as
  YAML through the pinned `yaml` package
  ([Implement `kore` as a Node.js TypeScript executable](decisions/0001-kore-typescript-cli.md#decision),
  [The Service records are read as block-style YAML through one pinned module](decisions/0321-the-service-records-are-read-as-block-style-yaml-through-one-pinned-module.md)).
- **Config is validated before a command runs.** Every command validates the
  repository's configuration before it runs, so a failure is deterministic and
  comes before any mutation.
- **A read never mutates, and a mutation names its target.** `doctor`, `validate`, `status`
  and `journal` never mutate; every mutation names its environment and its
  configured context, never the current one.
- **Consent before destruction.** A destructive action asks for consent, and
  one that destroys retained data asks a second time; the CLI keeps these gates.
- **One mutation at a time per cluster, and safe to rerun.** A mutation
  holds the environment's lock, and a lock is broken only when its owner is
  provably dead
  ([The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md#decision)).
  A rerun is safe ([Safety principles](../../principles/safety/README.md), Every operation
  is safe to retry).
- **The journal is append-only.** Operations are written only through the
  journal module, never edited by hand.
- **Secrets stay off disk.** The journal never records a runner call's input
  or environment and redacts secret-looking values; secrets stream through
  stdin only ([Platform principles](../../principles/platform/README.md), Secrets live only in the secrets store).
- **Side effects behind one runner.** Every external process runs through the
  injectable runner, so every command is testable without a cluster.
- **Fail fast and name the cause.** A hung child is ended by the watchdog and a
  kubectl read carries a request timeout, so a failure names its cause and is
  never just a timeout ([Platform principles](../../principles/platform/README.md), It just
  works).
- **Errors are actionable.** An error says what is wrong and how to fix it, and
  only expected errors are handled ([Platform agent principles](../../principles/platform-agents/README.md),
  An agent is a first-class user).
- **Machine-readable output, usage in step.** A command that reports state
  offers JSON, and the usage text and docs change with the command
  ([Platform agent principles](../../principles/platform-agents/README.md), An
  agent is a first-class user).
- **Tools hold the code rules.** The compiler runs in strict mode. Lint refuses
  `any`, and refuses an import that goes past the `index.ts` of another code
  domain. The commit hook formats the code and refuses a comment.
- **Opt-in checks stay opt-in.** The rollout-feasibility and container smoke
  specs need helm, yq or docker and run only when asked, never in ordinary test
  runs ([Rollout feasibility and container smoke before live contact](decisions/0036-rollout-feasibility-and-container-smoke.md#decision)).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. They
start from the context map's Code line for `cli`.

- `tools/kore/src/cli/`: the entry point and dispatch (`cli*`, `index*`), the
  command table (`commands.ts`) and usage (`usage*`), argument parsing
  (`flags*`), the command context (`context*`), the mutation wrapper
  (`mutation*`), output (`output*`), and `commands-read*`, the module of this
  domain's own `doctor`, `validate` and `journal`. Every other `commands-*`
  module, and `image-lock-flag*`, `local-chart-lock*` and `post-render*`, stay
  with their domains.
- `tools/kore/src/diagnostics/**`: doctor, its environment checks and the
  portability check.
- `tools/kore/src/runtime/`: the runner and its fakes (`runner*`), the journal,
  the environment lock with its owner record and recovery (`lock*`), process
  listing, the retry, the request timeout and the watchdog. The host lease and
  host locks (`host-*`), the live lock and live specs (`live-*`), the nightly
  scripts, `environment-state*`, `helm-timeout*` and the code domain's
  `index.ts` and `runtime-support.ts` are not claimed. Once Local environment
  claims `host-*`, the ownership check reports `runtime` as a straddle for the
  two charters to settle.
- `tools/kore/src/config/`: `validate*`, `schema-subset*`, `overlay-*` and
  `environment-errors*`. The rest of `config` is named one module family at a
  time by the domains that own its rules. The ownership check reports `config`
  (with Database change safety) and `platform` (with App release pipeline) as
  straddles, an audit warning: the context map names both as code domains that
  serve many domains.
- `tools/kore/src/platform/rollout-feasibility*` and `container-smoke*`: the
  two checks [Rollout feasibility and container smoke before live contact](decisions/0036-rollout-feasibility-and-container-smoke.md)
  decides, whose home is this domain. Their opt-in specs,
  `integration/platform/rollout-upstream.spec.ts` and
  `container-smoke.docker.spec.ts`, come with them.
- The integration specs of the CLI's mechanics: `integration/cli/**`, the
  `cli-dispatch-*` specs and their support, the journal and mutation specs,
  doctor's and the portability check's specs, the operations-docs spec (which
  keeps the operator guide in step with the commands), and the runner, lock
  and process specs in `integration/runtime/`.
- `tools/*/integration/contracts/cli/**`: the contract tests this domain writes
  as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: the `cli-validate-*`, `cli-ops` and `cli-policy` integration
  specs, which prove other domains' rules through the CLI; the cloudflare and
  OpenTofu stack specs in `integration/diagnostics/`; `tools/kore/package.json`
  and the test configuration, which every domain's tests share. The npm lockfile
  is the platform owner's.

## Capability requests

The Kore CLI files none today. It asks nothing of another domain.

Filed against it: Local environment names `cli` in the context map's Who asks
whom, for the commands `kore local` runs in. While drafting this charter,
[Decide the Kore CLI's built capabilities: command table, output, contexts, lock, journal, runner and doctor](https://github.com/corekraft/kore/issues/2522)
(`shape:decision`) was filed to decide the built capabilities that no accepted
ADR covered yet. The record in Decisions below decides seven of them.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Implement `kore` as a Node.js TypeScript executable](decisions/0001-kore-typescript-cli.md) and
[Rollout feasibility and container smoke before live contact](decisions/0036-rollout-feasibility-and-container-smoke.md),
both `accepted`. They move into `decisions/` here with #2426. It also leans on
[Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md) and
[Keep provider specifics in environment overlays](../../decisions/0012-environment-overlays-hold-provider-specifics.md)
(platform-wide), and on
[Render for portability and redact rendered output](../catalog-engine/decisions/0021-render-redaction-and-portability-rendering.md)
and [Restart readiness and transient kubectl retry](../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md)
(the catalog engine's).

Accepted on 2026-12-09:
[The Kore CLI's built mechanics are decided as capabilities](decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md)
decides the command table, structured output, the named context for a
mutation, the environment lock, the operation journal, the injectable runner
and doctor. It cites the two accepted records above that already decide parts
of them, and changes neither.
