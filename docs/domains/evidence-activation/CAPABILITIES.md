---
status: active
summary: The capabilities Evidence and activation offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items, with activation reported for local and kore-vps apart.
last-verified: 2026-12-16
capabilities:
  [
    {
      id: flag-activation-gate,
      title: A flag turns on only from recorded proof for its environment,
      status: decided,
      flag: none,
      flag-reason: "The gate every platform flag passes through: developer tooling outside any cluster, which the judge precheck treats as no-behaviour-change (“The judge precheck treats developer tooling as no behaviour change”), built with “Live proof gates activation, not merge”; no flag can guard the tool that turns flags on",
      products:
        [
          evidence-activation,
          ship-an-app,
          suborg-sandbox,
          host-maintenance,
          rebuild-the-box,
          names-on-vps,
        ],
      items: [1504],
      decided-by: [77, 127],
      environments:
        {
          local: "live-run outcome docs/ideas/0045 (autoscaling-defaults) and its flag.activated record",
        },
    },
    {
      id: flag-proof-audit,
      title: "Every flag on without proof is reported, with waivers listed apart",
      status: decided,
      flag: none,
      flag-reason: "A read-only audit over the overlays and the outcome records; it changes nothing, so a flag would guard nothing",
      products: [evidence-activation],
      items: [1493],
      decided-by: [77, 127],
      environments: {},
    },
    {
      id: proof-clearance,
      title: One recorded clearance turns a flag on in every non-local environment,
      status: decided,
      flag: none,
      flag-reason: "Developer tooling outside any cluster (“The judge precheck treats developer tooling as no behaviour change”): flag activate reads the clearance on the agents' host, and each flag it clears still turns on only through its own activation",
      products: [evidence-activation, ship-an-app],
      items: [1989, 2022, 2233],
      decided-by: [188, 194],
      environments: {},
    },
    {
      id: vps-proof-slots,
      title: A flag is rehearsed at its head before it takes a kore-vps proof slot,
      status: decided,
      flag: none,
      flag-reason: "A read-only check and ordering on the agents' host: it runs tests and offline renders and turns nothing on, and nothing it does runs live",
      products:
        [evidence-activation, ship-an-app, suborg-sandbox, names-on-vps],
      items: [2209, 2210, 2213],
      decided-by: [194],
      environments: {},
    },
    {
      id: app-flag-activation,
      title: The platform turns an app flag on from an activation window over its own evidence,
      status: decided,
      flag: app-delivery,
      products: [evidence-activation, ship-an-app, app-flags],
      items: [1524, 1530, 1562, 1566],
      decided-by: [77, 173, 174],
      environments: {},
    },
    {
      id: flag-manifest,
      title: "One manifest declares every flag's kind, environments and prerequisites, and validation refuses a flag it does not declare",
      status: decided,
      flag: none,
      flag-reason: "A read and validation over the manifest: it turns no flag on and changes no cluster behaviour by itself, so no flag guards it",
      products: [evidence-activation],
      items: [1676, 2055],
      decided-by: [148],
      environments: {},
    },
    {
      id: flag-retirement,
      title: "A feature flag that has soaked on in every environment it applies to, or a feature or harness flag proven and activated in local under flag-retire-local, retires in one contract-step pull request, written by harness flag retire",
      status: decided,
      flag: none,
      flag-reason: "Developer tooling: flag retire writes the removal of a flag that is already on everywhere, or of a flag proven in local under flag-retire-local, and the contract-step pull request it prints is the change that deletes the flag",
      products: [evidence-activation],
      items: [1502],
      decided-by: [149],
      environments: {},
    },
    {
      id: staged-flag-comparison,
      title: A staged app flag advances a stage only on a stage record that compares its treated users with a control group on platform evidence,
      status: decided,
      flag: app-delivery,
      products: [evidence-activation, app-flags, factory],
      items: [5698, 5910],
      decided-by: [174, 287, 288, 290],
      environments: {},
    },
  ]
---

# Evidence and activation capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md). Activation is reported for each environment apart:
`local` is the k3d overlay, and kore-vps is the `vps` overlay
([Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)).
Local evidence never counts above `built`
([Local proof clears a flag for every non-local environment](decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)).

## flag-activation-gate

`harness flag activate` turns a platform flag on in one named environment only
when a confirmed verification outcome for that flag and environment is
recorded, and records a `flag.activated` event labelled `<flag>@<environment>`.
The proof is a live run, or an owner waiver backed by the owner's comment.

- **Decided by** [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md)
  (live proof gates activation) and
  [An owner waiver recorded in an outcome counts as proof for a flag](decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md)
  (an owner waiver counts as proof), both accepted.
- **Flag:** none. It is the gate itself.
- **Products:** this domain, and each cross-domain product, which owns its own
  end-to-end activation and turns its flags on through this gate.
- **Items:** #1504, the v1 activation of every applicable vps flag, one per run.
- **Environments:** local: in use. 1 of 1 environment flag and 17 of 48
  feature flags are on, 15 of them from a live run (`harness flag progress
--environment local`, 2026-11-29). kore-vps: no flag activated (0 of 4
  environment flags, 0 of 50 feature flags).

## flag-proof-audit

`harness flag audit` reports every flag that is on in an overlay with no proof
for that environment, and lists apart each flag that rests on an owner waiver.
kb-check reports it (AGENTS.md, A change activates in stages, each on proof: _Audited: `flag-activation`_).

- **Decided by** [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md) and [An owner waiver recorded in an outcome counts as proof for a flag](decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md), both accepted.
- **Flag:** none, a read-only audit.
- **Items:** #1493, the vps-limited audit and the guardrail request to enforce
  it. Its mode stays audit until the owner approves that request
  ([Guardrails change automatically and activate with approval](../factory/decisions/0080-guardrails-change-freely-activate-with-approval.md)).
- **Environments:** local: the audit passes, with three harness flags on under
  an owner waiver. kore-vps: the audit passes, with no flag on.

## proof-clearance

A release gate clears a flag from proof that the flag was active and its
flagged behaviour worked at run time, and `flag activate` accepts that recorded
clearance in every non-local environment, so an unchanged feature is not proven
again in each one. Evidence freshness says whether old proof still fits a
candidate. With [Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md), the proof that clears is a kore-vps proof, and
`local` keeps its own recorded local run.

- **Decided by**
  [Local proof clears a flag for every non-local environment](decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)
  and [Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md),
  both accepted.
- **Flag:** none today. The two ideas behind it (0089 and 0093) are
  `feature-flagged`; the change that builds them declares its flag in the
  flag manifest, and this entry then names it.
- **Products:** this domain, and Ship an app from push to flag-on, the first
  product that activates from it on vps.
- **Items:** #1989 (a clearance's proof records its provenance), #2022 (`flag
activate` accepts a clearance) and #2233 (the first proof through the
  kore-vps path, with the AGENTS.md wording change).
- **Environments:** none activated. Until #2022 lands, [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md) holds and each
  environment needs its own proof.

## vps-proof-slots

`harness proof rehearse` runs a flag's tests at its head commit, checks that
its flag-off render matches main's, leaving out the field values that two
renders of main vary in (those are left out and not checked), and that its
flag-on render completes, and writes the rehearsal record. `harness proof slots`
orders the rehearsed flags for kore-vps bring-ups, two or three independent
flags per bring-up.

- **Decided by** [Live proofs run on kore-vps, top cross-domain products first](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md), accepted.
- **Flag:** none, a read-only check and ordering that runs nothing live.
- **Products:** this domain, and the cross-domain products whose live proofs
  run on vps.
- **Items:** #2209, #2210 and #2213.
- **Environments:** it runs on the agents' host only and activates nothing.

## app-flag-activation

The platform turns an app flag on from an activation window: it reads the
evidence set the platform produces, decides the window's verdict, writes the
app flag outcome bound to the signed image digest, and only on `confirmed`
changes the flag's state. For an overlay flag the state is a git change the judge merges. For a staged app flag the state is a call to the flag service.

- **Decided by** [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md)'s refinement of 2026-11-23 (accepted): an app flag's
  proof is a `platform-window` outcome over series the platform produces. The
  window's own rules are in
  [The platform turns an app flag on from evidence it collected itself](decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)
  and who acts in
  [The platform turns an app flag on under a controlled rollout](decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md),
  both accepted by the owner on 2026-11-30 (#2560 and #2270).
- **Flag:** `app-delivery`, the flag that holds the app delivery machinery
  ([The platform turns an app flag on under a controlled rollout](decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md)), declared in `infra/catalog/flags.yaml`.
- **Products:** this domain; Ship an app from push to flag-on, which proves it
  end to end on vps (#1534); and App flags, whose state it changes.
- **Items:** #1524 (the activation command), #1530 (the owner hears of a failed
  or inconclusive window), #1562 (the proof in a preview app) and #1566 (the
  spike on how an app reads its own outcomes). Built before shape labels
  existed: the recording rules (#1515), the `platform-window` source (#1517),
  the verdict (#1518), the evidence reader (#1520) and the outcome writer
  (#1522).
- **Environments:** none activated. `app-delivery` is off in local and in
  kore-vps.

## staged-flag-comparison

A staged app flag moves from one activation stage to the next only on a stage
record. The record holds the counts of treated users and control group users and
of the bad users in each. The counts come from platform evidence. The record
holds a verdict, and the flag service stores it in the table `stage_records`.
An inconclusive comparison waits. A return needs a return record, which is a
row of the table `changes`, as the return rule of the first ADR below says.

- **Decided by** these ADRs (all proposed 2026-12-16):
  - [A staged flag advances only on a stage record and a return needs a return record](decisions/0288-a-staged-flag-advances-only-on-a-stage-record-and-a-return-needs-a-return-record.md)
  - [A refuted staged flag restarts only by a recorded retry from its flag owner role or the platform agent](decisions/0287-a-refuted-staged-flag-restarts-only-by-a-recorded-retry-from-its-flag-owner-role-or-the-platform-agent.md)
  - [A live proof or an owner waiver clears a staged flag for stage 1 only](decisions/0290-a-live-proof-or-an-owner-waiver-clears-a-staged-flag-for-stage-1-only.md)
- **Flag:** `app-delivery`, the flag that holds the app delivery machinery.
- **Products:**
  - This domain.
  - App flags, whose staged state it posts to.
  - App flags, whose flag service refuses an advance without the record.
  - Factory, whose judge keeps its other checks.
- **Items:**
  - [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698) (the decision for the stages)
  - [Decide how Kore compares the users who have a change with the control group at each rollout stage](https://github.com/corekraft/kore/issues/5910) (the comparison with the control group)
- **Environments:** none activated.

## flag-manifest

One manifest, `infra/catalog/flags.yaml`, declares each flag's kind (feature,
environment or harness), the environments it applies to, the flags it requires
and where it does not apply. Validation refuses a flag it does not declare.

- **Decided by**
  [A flag manifest declares each flag's kind, environments and prerequisites](decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md)
  (accepted on #2559, 2026-11-30, with its refinements of #1676 and #2055).
- **Flag:** none. It is a read and validation over the manifest.
- **Products:** this domain.
- **Items:** #1676 and #2055, both closed.
- **Environments:** none; it activates nothing.

## flag-retirement

`harness flag retire` removes a feature flag that is on in every environment it
applies to, after its soak, and prints each remaining reference for the writer
to delete in one contract-step pull request. With `flag-retire-local` on, a flag proven in `local` retires with no soak ([A feature or harness flag retires once it is proven and activated in local](decisions/0252-a-feature-or-harness-flag-retires-once-it-is-proven-and-activated-in-local.md)).

- **Decided by**
  [A feature flag retires after it soaks on in every environment it applies to](decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md)
  (accepted on #2559, 2026-11-30, with its refinement of 2026-11-28).
- **Flag:** none. It is developer tooling, and the pull request it prints is
  the change that deletes a flag already on everywhere, or one proven in local.
- **Products:** this domain.
- **Items:** #1502, built in PR #2093.
- **Environments:** none retired. The soak length (`retireSoakDays`) and the
  flag-off gap stay open owner decisions.
