---
status: active
summary: Evidence and activation decides when a flag may turn on and records why. It holds the proof a flag is turned on from, clearances and their provenance, the activation window for app flags, and flag governance from the manifest to retirement. It never builds the capability a flag guards, and never writes an idea's outcome.
last-verified: 2026-11-29
owns:
  [
    "docs/domains/evidence-activation/**",
    "infra/catalog/flags.yaml",
    "infra/catalog/schemas/flags.schema.json",
    "tools/harness/src/flag/**",
    "tools/harness/src/proof/**",
    "tools/harness/src/cli/flag-*",
    "tools/harness/src/cli/proof-*",
    "tools/harness/src/testing/flag-support.ts",
    "tools/harness/integration/flag*",
    "tools/kore/src/config/flag-*",
    "tools/kore/integration/config/flag-manifest.spec.ts",
    "tools/kore/src/platform/evidence-reader*",
    "tools/*/integration/contracts/evidence-activation/**",
  ]
---

# Evidence and activation

Every capability ships dark behind a flag, and something has to say when that
flag may turn on. Evidence and activation is that domain. It reads recorded
proof, decides whether it covers a flag in a named environment, and records the
activation. For an app flag, it collects the evidence itself. It also governs
the flags: which ones exist, where each applies, what each requires, and when
one has soaked long enough to retire.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **A flag turns on only from recorded proof for its environment** (capability
  `flag-activation-gate`). `harness flag activate` turns a platform flag on in
  one named environment from a confirmed verification outcome for that flag and
  environment, and records `flag.activated`. The proof is a live run, or an
  owner waiver backed by the owner's comment. It refuses a flag whose required
  flag is off there. Decided by
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md) and
  [An owner waiver recorded in an outcome counts as proof for a flag](decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md).
- **Every flag on without proof is reported** (capability `flag-proof-audit`).
  `harness flag audit` lists each flag that is on with no proof, and each flag
  that rests on a waiver apart from a live run. `harness flag progress` shows
  how far one environment is from every applicable flag on, and which flag to
  prove next. The vps-limited audit and its guardrail request are #1493.
- **One recorded clearance turns a flag on in every non-local environment**
  (capability `proof-clearance`). A clearance rests on runtime proof with its
  provenance, and evidence freshness says whether old proof still fits a
  candidate. Decided by
  [Local proof clears a flag for every non-local environment](decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md),
  as [Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)
  refines it: a kore-vps proof clears non-local environments, and `local` keeps
  its own recorded local run. Built by #1989, #2022 and #2233.
- **A flag is rehearsed at its head before it takes a kore-vps proof slot**
  (capability `vps-proof-slots`). `harness proof rehearse` and
  `harness proof slots` ([Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)).
- **The platform turns an app flag on from an activation window over its own
  evidence** (capability `app-flag-activation`). It reads the evidence set,
  decides the window's verdict, and writes the app flag outcome bound to the
  signed digest. Only on `confirmed` does it change the flag's state, as a git
  change the judge merges. Decided by [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md)'s refinement of 2026-11-23. The
  window's rules are in
  [The platform turns an app flag on from evidence it collected itself](decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)
  and who acts in
  [The platform turns an app flag on under a controlled rollout](decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md),
  both `proposed` (#2560, #2270). The building blocks are built (#1515, #1517,
  #1518, #1520, #1522). The command is #1524, behind the `app-delivery` flag.
- **Flag governance.** The flag manifest
  ([A flag manifest declares each flag's kind, environments and prerequisites](decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md))
  and retirement after a flag soak
  ([A feature flag retires after it soaks on in every environment it applies to](decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md),
  `harness flag retire`) are built. Both ADRs were accepted on #2559 and are
  capabilities (`flag-manifest`, `flag-retirement`).

## Activation routes and exceptions

The platform principle
[A change activates in stages, each on proof](../../principles/platform/change-activates-in-stages.md)
keeps the short rule. This section keeps each route and each
exception.

- **What needs a flag.** A change to what runs in a cluster needs a flag and a
  declared safety pattern. Images, chart values, ports, probes, scheduling and
  readiness are changes of this kind. The change can merge before its live run.
  The live run is the gate for activation.
- **Staged-release exception.** A nonprod release bump may declare
  staged-release. The exception is open. The judge accepts it only while
  `judge-staged-release` is on, and the flag gates only the pattern. Once the
  flag is on, a release still reaches kore-nonprod with no live run before
  merge. The points that somebody must decide first are listed in
  [A nonprod release bump declares staged-release](../../decisions/0406-a-nonprod-release-bump-declares-staged-release.md).
- **Proof routes.** `harness flag activate` accepts one of these proofs for a
  platform flag and an environment:
  - a recorded live-run verification outcome.
  - a recorded release-gate clearance of local proof, while the clearance path
    is on. Decided by
    [Local proof clears a flag for every non-local environment](decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md).
  - an owner waiver. Decided by
    [An owner waiver recorded in an outcome counts as proof for a flag](decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md).
- **Local measurement.** This route applies in local, while
  `flag-activate-measurement` is on in the local overlay. There,
  `harness flag activate` also activates a declared harness flag under the
  measurement proof, with no recorded outcome. Decided by
  [Local turns a harness flag on to measure it](decisions/0256-local-turns-a-harness-flag-on-to-measure-it.md).
- **The loop activates a flag itself.** Inside the owner's charter, the loop
  runs `harness flag activate` after a confirmed outcome. In a production
  environment, the advisor or a challenged brief must decide it first. Decided
  by
  [The delivery loop improves itself inside an owner charter](../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md)
  and [The owner keeps only money](../../decisions/0222-the-owner-keeps-only-money.md).
- **A platform-owned app flag.** The platform activates it under a controlled
  rollout, as a feature flag or a dark launch. It does so after its manifest
  criteria hold and the platform records an outcome. Decided by
  [The platform turns an app flag on under a controlled rollout](decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md).
  Revised by
  [App delivery answers revise the bump judge, app flag activation and the copy transport](../../decisions/0211-app-delivery-answers-revise-the-bump-judge-app-flag-activation-and-the-copy-transport.md).
- **A cluster-facing `no-behaviour-change`.** It has no flag, so it needs a
  live run before merge. A green identity check that proves its output
  identical replaces the live run. Decided by
  [Code and config carry no comments](../../decisions/0204-code-and-config-carry-no-comments.md#decision).
- **A first-install change.** Some changes act only on a first install, and no
  flag can hold them. Before merge, such a change needs a live run on an empty
  target. It needs one for each environment that it changes. Decided by
  [A first-install change that no flag can hold proves itself on an empty target](../../decisions/0248-a-first-install-change-that-no-flag-can-hold-proves-itself-on-an-empty-target.md).
- **Retirement.** A feature or harness flag that applies to `local` retires
  when it is on, proven and activated in `local`. It needs no soak and no read
  of another environment. This is an exception to the live-proof gate. The
  behaviour goes to other environments at their next rollout, with no live
  run. Decided by
  [A feature or harness flag retires once it is proven and activated in local](decisions/0252-a-feature-or-harness-flag-retires-once-it-is-proven-and-activated-in-local.md).
  - A retired harness flag keeps its catalog entry, marked `retired: true`,
    and its local overlay entry as `true`. A later change removes them when it
    shows that no older harness bundle reads them.
  - This rule applies while `flag-retire-local` is on in the local overlay.
    When it is off, the soak rule applies. Decided by
    [A feature flag retires after it soaks on in every environment it applies to](decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md).
- **Flags from the flag file of agent-runtime.** These flags have no stages. Each change that turns one on names the recorded run of the environment before. Decided by [agent-runtime can take flag states from an optional file](../agent-runtime/decisions/0404-agent-runtime-can-take-flag-states-from-an-optional-file.md).

## Activation, by environment

Activation is reported for each environment apart, since a proof in one never
activates a flag in another ([Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md), Consequences).

- **local** (the k3d overlay): 1 of 1 environment flag and 17 of 48 feature
  flags are on, 15 of them from a live run. Three harness flags are on under an
  owner waiver. `app-delivery` is off. Source:
  `harness flag progress --environment local` and `harness flag audit`,
  2026-11-29.
- **kore-vps** (the `vps` overlay): no flag is on (0 of 4 environment flags,
  0 of 50 feature flags). #1504 turns them on one per run, in prerequisite
  order. The first proof through the kore-vps path is #2233.

## What it does not offer

- **Turning an app flag off by itself after a regression.** This domain does
  not offer it today. After activation a regression only alerts, notify-only
  ([Give the platform organization default dashboards, notify-only alerts and default retention](../signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)).
  An automatic turn-off is an enforcing guardrail, so it would come as a filed
  capability request through a guardrail request
  ([Guardrails change automatically and activate with approval](../factory/decisions/0080-guardrails-change-freely-activate-with-approval.md)).
- **An owner waiver as proof in a production environment.** This domain does
  not offer it today: `flag progress` and `flag activate` refuse it on vps, as
  [vps v1 is every applicable flag proven live, one per run, from release locks](../../decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md)
  (`proposed`, platform-wide) says. A waiver for vps would come as a filed
  capability request whose decision revisits that ADR.
- **An in-cluster activation controller.** This domain does not offer one
  today. A command run by the delivery loop writes the change and the judge
  merges it ([The platform turns an app flag on from evidence it collected itself](decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md), accepted on #2560). A controller would come as a filed
  capability request.
- **Evidence from series an app pushes.** This domain does not offer it. An app
  flag's evidence is only what the platform produces ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md), refinement of
  2026-11-23).
- **An app's read-only view of its own outcomes.** This domain does not offer it
  today. The spike [Spike: choose how an app reads its own outcomes, read-only](https://github.com/corekraft/kore/issues/1566) chose its form: the record in git, with
  no run-time file in v1 ([An app reads its own flag outcomes from the git record](../app-flags/decisions/0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md), accepted).
- **Retiring an environment or harness flag.** This domain does not offer it
  today. [A feature flag retires after it soaks on in every environment it applies to](decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md) makes only feature flags eligible.

## Next to other domains

- **App flags** holds an app's flag state in git and delivers it into the pod.
  This domain decides when the state turns on and writes the change (#1524).
  App flags never changes a state by itself. #1524 waits on App flags' #1571.
- **Signals and alerts** owns the one notify-only alert path. A failed or
  inconclusive window reaches the owner through it (#1530). The part that raises
  an alert from an event that is not a series is Signals and alerts' #2544.
- **Telemetry** (dormant) produces the series an activation window reads. The
  recording rules in `infra/observability/` and the agentgateway request series
  (#2145) are Telemetry's. This domain reads them through its evidence reader
  and owns none of them.
- **Factory delivery loop** owns ideas and their outcomes ([Ideas and outcomes are markdown records mirrored to issues](../factory/decisions/0079-idea-and-outcome-records.md)), the
  `harness outcome` tool that writes them, goal check ([Goal check decides an idea's outcome from observed evidence](../factory/decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md), #2023), the
  stage ledger, and the release gate and evidence freshness roles under
  `.claude/factory/`. This domain owns what a verification outcome proves: the
  sources a flag's proof may carry and how `findProof` reads them. It also owns
  the clearance those roles produce and `flag activate` accepts.
- **Platform releases** owns which chart lock a proof may run on ([Publish signed configuration charts from main for local proofs](../platform-releases/decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)).
  `flag activate` enforces it when it reads the lock a proof recorded.
- **Admission policy** (dormant) owns constraint promotion, which reads recorded
  evidence. This domain owns the evidence, not the promotion.
- **Local environment** (dormant) brings up the local overlay. What a local
  proof clears is this domain's.
- **Each domain activates its own flags** through `flag activate`, for example
  Platform releases' sizing flags (#2527). A cross-domain product owns its
  end-to-end activation ([Lanes are products built from capabilities](../../decisions/0190-lanes-are-products-built-from-capabilities.md)). This domain owns the gate, not their
  activations.
- **Change evidence is not this domain's.** The evidence a pull request carries
  for its head ([Every pull request carries evidence tied to its head commit](../../decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md),
  `harness pr evidence`) is platform-wide. This domain's evidence is the proof
  behind an activation.

## Invariants

- **Only `harness flag activate` turns a platform flag on,** after a recorded
  verification outcome for that flag and environment
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **A waiver is a source, not a result.** An owner waiver is recorded with the
  URL of the owner's comment and never claims a live run. A live run found for
  the same flag and environment is preferred, and `flag audit` keeps every
  waiver in view
  ([An owner waiver recorded in an outcome counts as proof for a flag](decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md#decision)).
- **A cluster-facing `no-behaviour-change` is never activated.** It has no flag,
  so it needs a live run before merge, and a waiver never reaches it
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [An owner waiver recorded in an outcome counts as proof for a flag](decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md#decision)).
- **Proof is runtime evidence.** A clearance needs evidence that the flag was
  active and its flagged behaviour worked at run time. A design, a plan or CI
  status alone is not proof, and evidence freshness never grants a clearance
  ([Local proof clears a flag for every non-local environment](decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md#decision)).
- **Each environment is activated apart.** A kore-vps proof clears non-local
  environments only. A flag turns on in `local` only after its own recorded
  local run, never one on the agents' host
  ([Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md#consequences)).
- **Live proofs run on kore-vps, after a passing rehearsal.** Nothing runs live
  on the agents' host, and no flag takes a proof slot without a passing
  rehearsal at the same head commit
  ([Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md#decision)).
- **A cluster-free replay on files may prove a harness flag in local.** It runs
  only harness code, on the agents' host, and starts no cluster, container or
  deployment. Its record has Source live-run and names the host, the commit and
  each injected input. The words "never one on the agents' host" above are about
  live runs on a cluster
  ([Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md#refinement-2026-12-10-a-cluster-free-replay-on-files-can-prove-a-harness-flag-in-local)).
- **An app flag is proven by platform evidence.** Its proof is a
  `platform-window` outcome over series the platform produces, never series the
  app pushes. `live-run` and `owner-waiver` stay valid
  ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#refinement-2026-11-23-an-app-flag-is-proven-by-platform-evidence),
  refinement of 2026-11-23).
- **Records are append-only.** Recorded outcomes and the stage ledger are
  written only through their owning tool, never by hand
  ([An owner waiver recorded in an outcome counts as proof for a flag](decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md#decision),
  Expand-contract).
- **An audit starts in audit mode.** The flag audit warns, and enforcing it
  waits for an approved guardrail request
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Guardrails change automatically and activate with approval](../factory/decisions/0080-guardrails-change-freely-activate-with-approval.md)).
- **Reading never mutates.** `flag audit`, `flag progress`, `proof rehearse` and
  `proof slots` change nothing. `flag activate` names the environment it
  mutates.
- **An outcome issue closes on recorded proof.** Activation work uses `Refs`
  until its green run is recorded
  ([Testing principles](../../principles/testing/README.md), Try it, then observe it;
  [An outcome issue closes on recorded proof, not on merge](../../decisions/0097-an-outcome-issue-closes-on-recorded-proof-not-on-merge.md)).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `infra/catalog/flags.yaml` and its schema: the flag manifest ([A flag manifest declares each flag's kind, environments and prerequisites](decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md)).
- `tools/harness/src/flag/**` and the `flag-*` commands in
  `tools/harness/src/cli/`: activation, the audit, progress, proof lookup
  (`findProof`), the app flag window's verdict, record and store, and
  retirement. The flag test support and the `flag*` integration specs go with
  them.
- `tools/harness/src/proof/**` and the `proof-*` commands: proof rehearsal and
  proof slots.
- `tools/kore/src/config/flag-*` and its integration spec: the manifest's
  validation in the kore CLI.
- `tools/kore/src/platform/evidence-reader*`: the Prometheus reader an
  activation window uses.
- `tools/*/integration/contracts/evidence-activation/**`: the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed:
  - `tools/harness/src/outcome/**` and `tools/harness/src/cli/outcome-*`: the
    idea and outcome records ([Ideas and outcomes are markdown records mirrored to issues](../factory/decisions/0079-idea-and-outcome-records.md)) are Factory's.
  - `tools/harness/src/evidence/**`: change evidence ([Every pull request carries evidence tied to its head commit](../../decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)).
  - `tools/harness/src/capability/**` and `flow/proof-activation*`: the ladder
    and flow measures, which read this domain's records.
  - `tools/kore/src/config/features.ts`: hands each flag to the charts and is
    the catalog engine's.
  - `tools/kore/src/config/provider-flag-errors*`: provider facts, not flag
    edges ([A flag manifest declares each flag's kind, environments and prerequisites](decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md)).
  - The harness flags' own guards across `tools/harness/src/`: each belongs to
    the tooling it guards.
  - `infra/app-outcomes/`: the app flag outcome store, with no tracked file yet.
    The change that writes the first one adds its glob here.

## Capability requests

Evidence and activation files requests against:

- **App flags:** #1571, the per-app flag state that #1524 changes. This corrects
  the context map's row, which names #1524 itself.
- **Signals and alerts:** #2544, raising an alert from an event that is not a
  series, for #1530.
- **Telemetry:** the evidence set's series. The request series come with #2145
  and the agentgateway data-plane flags, so nothing new is filed.

Two more corrections to the context map, which a context map follow-up makes:

- **#2023 is Factory delivery loop's,** not this domain's. It is goal check
  ([Goal check decides an idea's outcome from observed evidence](../factory/decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md)),
  which records an idea's outcome, and it is labelled `product-factory`. The
  products table still lists it in this domain's row.
- **This domain owns clearances and what a verification outcome proves, not
  outcomes.** Outcomes are Factory delivery loop's
  ([Ideas and outcomes are markdown records mirrored to issues](../factory/decisions/0079-idea-and-outcome-records.md)). Two lines
  of the map say otherwise: the Domain products table, whose capabilities for
  `evidence-activation` start with "Outcomes", and the Admission policy
  section's "Next to the 16, on evidence" line, which says Evidence and
  activation "owns clearances and outcomes".

Filed while drafting this charter, both against this domain:

- #2559 accepted [A flag manifest declares each flag's kind, environments and prerequisites](decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md) and [A feature flag retires after it soaks on in every environment it applies to](decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md) (2026-11-30), so the flag manifest and
  retirement are capabilities.
- #2560 accepted [The platform turns an app flag on from evidence it collected itself](decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) (2026-11-30), so the activation window's rules can be
  invariants.

Requests filed against this domain come from Ship an app from push to flag-on
(#1534), App flags (the state change), and every domain and cross-domain
product that turns a flag on.

## Open questions

- **The flag soak length.** It is configured as 14 days, the length [A feature flag retires after it soaks on in every environment it applies to](decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md)
  leaves open, and is still the owner's to set (#2559).
- **A flag turned off by hand leaves no ledger event,** so retirement fails
  closed on any revert. #2413 (Factory delivery loop) adds a flag-off ledger
  kind, and #2514 decides its facts.
- **Enforcing the vps flag audit** waits on the owner's approval of #1493's
  guardrail request.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[An owner waiver recorded in an outcome counts as proof for a flag](decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md)
(accepted),
[A flag manifest declares each flag's kind, environments and prerequisites](decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md)
(`proposed`),
[A feature flag retires after it soaks on in every environment it applies to](decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md)
(`proposed`),
[The platform turns an app flag on under a controlled rollout](decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md)
(`proposed`),
[The platform turns an app flag on from evidence it collected itself](decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)
(`proposed`) and
[Local proof clears a flag for every non-local environment](decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)
(accepted). They move into `decisions/` here with #2430. [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md), [vps v1 is every applicable flag proven live, one per run, from release locks](../../decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md) and [Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md),
which this domain reads, are platform-wide and stay at the root.
