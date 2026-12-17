---
status: accepted
scope: platform
summary: Live proof of a cluster-facing change gates turning it on in an environment, not merging it, except for changes declared no-behaviour-change.
date: 2026-11-11
last-verified: 2026-12-03
---

# ADR 0077: Live proof gates activation, not merge

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 4](../../infra/plans/11-agent-delivery-loop.md#step-4-feature-flags-and-activation-proof)

Refines: the "It just works" rule in [`AGENTS.md`](../principles/platform/README.md).

## Context

AGENTS.md says a change to what runs in a cluster is done only when a live run
proves it, before merge. That rule makes every cluster-facing merge wait on a
live cluster, which blocks trunk-based development and delivery on autopilot.
Under trunk-based development, a change that is merged but switched off cannot
cause friction for a user. What must be proven live is the moment a change
starts to affect an environment.

## Decision

Every change declares a safety pattern: `no-behaviour-change`,
`feature-flagged`, `dark-launched`, `branch-by-abstraction`, or
`expand-contract`. A flagged or dark-launched change may merge before a live
run. Live proof is required before its flag or launch turns on in an
environment, and that proof is recorded as the verification outcome. A change
declared `no-behaviour-change` that touches the cluster still needs a live run
before merge, because nothing gates it afterwards.

Feature flags are a `features:` map in each environment overlay, validated by
schema and off by default. Dark launch means a feature is on only in `local`.
There is no runtime flag service. Removing a flag after its outcome is
confirmed is part of the contract step.

## Consequences

AGENTS.md's "It just works" rule is rewritten in the step that adds feature
flags, not before, so no change can merge unproven without a flag to hold it.
The judge checks the declared pattern against the diff. Activation becomes an
explicit, audited event with live evidence attached.

## Refinement: a catalog component can be gated by a flag

A flag that only reaches chart values cannot hold back a whole component, which
the dark-launch pattern needs when a new controller is cataloged before it is
proven. A catalog component may set `featureFlag: <name>`, a flag declared in
the environment's `features:` map.

- Validation fails, naming the component, when the environment does not declare
  the flag (set it to `false` to keep the component off).
- A gated component is validated, pinned and rendered like any other. With the
  flag off, `kore local up` and `kore platform up` issue no command for it and
  `kore platform status` reports it as `gated-off`, not `missing`. A gated-off
  component is not a readiness prerequisite, so it never holds the admission
  gate shut. Turning the flag on installs it in its normal dependency order.
- Components without `featureFlag` behave exactly as before.
- An enabled component may not depend on a gated-off one; validation rejects
  it. Namespace enrollment and the image inventory skip a gated-off
  component's namespace, since nothing creates it.
- Only Helm and local-chart components can be gated: validation rejects a
  `featureFlag` on a manifest component, whose leftover install could not be
  detected.
- A flag turned off after install leaves a release nothing owns. For a gated-off
  Helm component, status does a read-only `helm status`: a remaining release
  reports `degraded` with the uninstall command and the option to turn the flag
  back on, `up` fails fast with the same message before installing anything,
  and enrollment and the image inventory keep covering its namespace while the
  release exists.
- A gated-off status does not fail `kore platform status`. A readiness
  requirement whose components are all gated off is recorded `skipped`, not
  `ready`. The platform generation includes each gating flag's value.

## Refinement 2026-11-23: an app flag is proven by platform evidence

Source: [GitHub issue #1532](https://github.com/corekraft/kore/issues/1532), under [#1510](https://github.com/corekraft/kore/issues/1510) and [#1486](https://github.com/corekraft/kore/issues/1486); [The platform turns an app flag on from evidence it collected itself](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) sets the evidence.

An app flag is not a `features:` entry in an overlay. Its state is a map in the
app's record in git, which Argo renders into a file the app mounts. Reading the
flag at run time means reading that mounted file, so a git revert rolls the flag
back. This keeps the "no runtime flag service" statement above: there is still
no service, only a file.

- An app flag's proof is an outcome with the source `platform-window`: an
  activation window over series the platform produces, never series an app
  pushes. `live-run` and `owner-waiver` remain valid sources for it.
- The overlay rule above is unchanged. Features in a `features:` map are still
  proven by a live run or an owner waiver.
- Why this changed: a harness outcome closes a numbered idea once, and an app
  flag is activated far more often, so the idea shape cannot carry it. The
  evidence rules sit in [The platform turns an app flag on from evidence it collected itself](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md).

## Refinement 2026-12-16: a flag service holds the state of an app flag

Source: the owner's words on the first design of this pull request: "it should be api driven.. maybe even db tables like an actual service".

The design is in [Feature flagging is a service with an API and database tables](../domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md).

This refinement replaces two statements for app flags. Both older refinements keep their words as history.

- It replaces the sentence "There is no runtime flag service." with this one: "A flag service holds the state of an app flag. The overlay `features:` map for platform flags stays a file, and no service answers it."
- It replaces one paragraph of the 2026-11-23 refinement. That paragraph says an app flag's state is a map in the app's record in git. It also says there is "only a file".
- The state of a staged or boolean app flag moves to the flag service in expand-then-contract steps. A flag with `source: file` keeps the old path until its contract step.
- A live run and an owner waiver stay valid sources for an app flag that is not staged.
- [A live proof or an owner waiver clears a staged flag for stage 1 only](../domains/evidence-activation/decisions/0290-a-live-proof-or-an-owner-waiver-clears-a-staged-flag-for-stage-1-only.md) limits that clearance for a staged flag.

This ADR sets how an app activates a feature for one user, a group, a percentage and all users:

- [A staged app flag reaches users in four stages and a canary that splits traffic stays refused](../domains/app-flags/decisions/0284-a-staged-app-flag-reaches-users-in-four-stages-and-a-canary-that-splits-traffic-stays-refused.md)
