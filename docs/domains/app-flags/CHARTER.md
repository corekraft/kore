---
status: active
summary: App flags holds each app's flag state in git, staged by user, group, percentage and all users, and delivers it into the pod as a mounted file, with no runtime flag service; it reads the flags an app declares, and it never decides a flag's state.
last-verified: 2026-12-16
owns:
  [
    "docs/domains/app-flags/**",
    "tools/kore/src/delivery/flags-manifest*",
    "tools/kore/src/delivery/flag-expiry*",
    "tools/kore/src/delivery/flag-state*",
    "tools/*/integration/contracts/app-flags/**",
    "infra/environments/*/flags/**",
  ]
---

# App flags

An application declares its own flags and reads them at run time; the platform
alone holds their on or off state. App flags is the domain between the two: it
keeps each app's flag state in git and delivers it into the app's pods as a
file, so a flag changes what running code does without a restart, a digest
change or a flag service.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **Per-app flag state, mounted into the pod** (capability `app-flag-state`).
  The state of every flag of an app is held in git and rendered into the pod as
  the directory `/etc/kore/flags`, holding `flags.json` shaped
  `{flag: boolean}`. A flag that is unknown or malformed, or a state file that is
  missing, reads as off. Decided by
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#refinement-2026-11-23-an-app-flag-is-proven-by-platform-evidence)'s
  refinement of 2026-11-23; the details (the path, the 30-second re-read, no
  `subPath`) are in
  [An app declares its flags and the platform holds their state](decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md),
  which the owner accepted as written on #2493 (2026-12-02). It is built by #1571 with the two requests below,
  behind the `app-delivery` flag.
- **The flags manifest an app declares.** The parser for an app's `flags.yaml`
  (each flag's name prefixed by its service, default off, owner, safety pattern,
  expiry and rollout) and the expiry warnings that never fail a release are
  built (`flags-manifest.ts`, `flag-expiry.ts`). They rest on [An app declares its flags and the platform holds their state](decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md), accepted
  on #2493, and are the capability `app-flag-declaration` in `CAPABILITIES.md`.

- **Staged flags** (capability `app-flag-staging`). A flag declared as `staged`
  turns on for one named user, one named group, a percentage of users and all
  users, in that order. The platform renders the state into a second key of the
  flag ConfigMap. The app evaluates it in its own process. A document that is
  bad keeps the last good state. Each stage's proof is in Evidence and
  activation.

  The first ADR that proposes it is
  [A staged app flag reaches users in four stages and a canary that splits traffic stays refused](decisions/0284-a-staged-app-flag-reaches-users-in-four-stages-and-a-canary-that-splits-traffic-stays-refused.md).
  The ADRs after it complete the proposal.

## What it does not offer

- **A network flag service.** App flags does not offer a service that an app
  calls to learn a flag. In-app evaluation of a mounted file is not such a
  service
  ([In-app evaluation of a mounted flag file is not a runtime flag service](decisions/0283-in-app-evaluation-of-a-mounted-flag-file-is-not-a-runtime-flag-service.md)).
- **A canary that splits traffic.** App flags does not offer it today; it would
  come as a filed capability request. A manifest may name the `canary` rollout
  kind, and the platform refuses it until then.
- **An app's run-time view of its own outcomes.** App flags does not offer it
  today. The spike [Spike: choose how an app reads its own outcomes, read-only](https://github.com/corekraft/kore/issues/1566)
  chose the git record, with no run-time file in v1, as recorded in
  [An app reads its own flag outcomes from the git record](decisions/0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md).
  A run-time file would come as a filed capability request against this domain.

## Next to other domains

- **Evidence and activation** decides when an app flag turns on, from an
  activation window, and writes the state change (#1524; [The platform turns an app flag on under a controlled rollout](../evidence-activation/decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md) and [The platform turns an app flag on from evidence it collected itself](../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)).
  It also governs the platform's own flags: the flag manifest
  `infra/catalog/flags.yaml`, proof and retirement ([A flag manifest declares each flag's kind, environments and prerequisites](../evidence-activation/decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md), [A feature flag retires after it soaks on in every environment it applies to](../evidence-activation/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md)). App flags
  holds the state it writes and never changes a state by itself.
- **App release pipeline** orders flag state pull requests in each app's queue,
  with a flag turned off going first (#1578), and owns the delivery
  ApplicationSet that hands each service its state (#2495).
- **Golden-path app kit** owns the workload chart that mounts the state
  (#2494) and the readers inside the app: the Kotlin BFF reads the mounted file
  (#1572) and the static frontend reads through its BFF (#1573).
- **Ship an app from push to flag-on** proves the whole path end to end (#1580
  in local, #1534 on vps).
- **A flag in an environment overlay is not an app flag.** A `features:` entry
  is a platform flag, and App flags holds none ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md), refinement of
  2026-11-23).

## Invariants

- **No runtime flag service.** There is still no service, only a file. An app
  flag's state is a file in git rendered into the pod, so a git revert rolls
  the flag back
  ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision),
  Decision and refinement of 2026-11-23). In-app evaluation of the mounted
  file is not a service.
- **One writer.** The platform alone writes an app's flag state; the app
  declares its flags and reads them, and never sets one
  ([Platform principles](../../principles/platform/README.md), One owner per resource).
- **Desired state lives in git.** The state is in this repository and Argo CD
  syncs it; Kore never reconciles it itself
  ([Platform principles](../../principles/platform/README.md), Each app requests its desired state from its own
  repository; [Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md#decision)).
- **A flag turns on only from recorded proof.** An app flag's proof is an
  outcome whose source is `platform-window`, `live-run` or `owner-waiver`
  ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#refinement-2026-11-23-an-app-flag-is-proven-by-platform-evidence),
  refinement of 2026-11-23).
- **The delivery is dark until proven.** What renders and mounts the state
  ships behind the `app-delivery` flag, which turns on only through
  `harness flag activate` after a recorded live-run outcome
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **Provider-neutral.** The file and its path are the same in every
  environment, and the app learns nothing of k3d or a cloud from it
  ([Platform principles](../../principles/platform/README.md), Applications use
  open standards).
- **Validated first.** The state and the manifest are JSON-compatible YAML. Kore
  checks each one against its schema before anything renders.

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `tools/kore/src/delivery/flags-manifest*` and `flag-expiry*`: the manifest
  parser and the expiry warnings. The rest of `tools/kore/src/delivery/` (the
  app eval that calls them, the attestations and the migration checks) is for
  the charters next door to claim; once one does, the ownership check reports
  the code domain as a straddle for the charters to settle.
- `tools/*/integration/contracts/app-flags/**`: the contract tests this domain
  writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: the app eval fixture `tools/kore/integration/delivery/fixtures/`,
  which App release pipeline's eval tests read; the workload and delivery
  charts, owned by the domains next door. The state files have no path until
  #2493 decides where they live; #1571 adds their glob here.

## Capability requests

App flags files requests against:

- **Golden-path app kit:** #2494, the workload chart mounts the state at
  `/etc/kore/flags`.
- **App release pipeline:** #2495, the delivery ApplicationSet hands each
  service its state.

Requests #2494 and #2495 block #1571. This corrects the context map, which says App flags files no
requests yet. Requests filed against App flags come from Golden-path app kit
(#1572, #1573), App release pipeline (#1578), Evidence and activation (#1524)
and Ship an app from push to flag-on.

The feature flags lane files four more requests for staged flags. Two decisions
answer them:

- [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698)
- [Decide how Kore compares the users who have a change with the control group at each rollout stage](https://github.com/corekraft/kore/issues/5910)

- **App flags:** the staged state shape, the targeting rules and these charter
  edits.
- **Golden-path app kit:** the second ConfigMap key, the BFF reader and its
  provider.
- **Evidence and activation:** the stage record, the return and the retry.
- **Factory:** the judge precheck of staged flag state files.

## Open questions

- **Where the state file lives.** Settled by [An app declares its flags and the platform holds their state](decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md), accepted on #2493 as
  written: the state is a separate per-app file in git, beside the app record.
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md)'s refinement and [An app is a service with a two-file record in Kore and its source in its own repository](../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md) had put flag state in the app record, and
  the built release schema
  (`infra/catalog/schemas/service-release.schema.json`) already keeps it in the
  per-app file (#1571).

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[An app declares its flags and the platform holds their state](decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)
(`accepted`) and
[An app reads its own flag outcomes from the git record](decisions/0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md)
(`accepted`). Both sit in `decisions/` here. Four more refine them. Each is `proposed`:

- [In-app evaluation of a mounted flag file is not a runtime flag service](decisions/0283-in-app-evaluation-of-a-mounted-flag-file-is-not-a-runtime-flag-service.md)
- [A staged app flag reaches users in four stages and a canary that splits traffic stays refused](decisions/0284-a-staged-app-flag-reaches-users-in-four-stages-and-a-canary-that-splits-traffic-stays-refused.md)
- [A flag document that is missing or invalid keeps the last good state, and a flag the document does not name reads off](decisions/0285-a-flag-document-that-is-missing-or-invalid-keeps-the-last-good-state-and-a-flag-the-document-does-not-name-reads-off.md)
- [The flag ConfigMap carries a second key for staged flag state and the app outcomes stay in the git record](decisions/0286-the-flag-configmap-carries-a-second-key-for-staged-flag-state-and-the-app-outcomes-stay-in-the-git-record.md)
