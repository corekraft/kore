---
status: accepted
summary: A hosted app asks Admission policy, by a recorded capability request, for its own admission rule, and Admission policy observes it first and moves it to enforce one environment at a time.
date: 2026-12-18
last-verified: 2026-12-18
---

# ADR 0305: A hosted app asks Admission policy for its own admission rule

Source: [`infra/plans/2-implementation.md` § Platform Bootstrap Completion Gate](../../../../infra/plans/2-implementation.md#platform-bootstrap-completion-gate)

Revises: [The application admission gate, closed at the end of the foundation](0054-application-admission-gate-closed-at-foundation.md), [A repeatable constraint promotion and rollback procedure](0072-constraint-promotion-procedure.md)

Decided by owner-main on issue [Decision: Should a hosted app add its own admission rule, observe it and move it to enforce?](https://github.com/corekraft/kore/issues/6622). The owner delegated the decision on 2026-12-17. The issue asks which route writes the rule: the Kore API, the Kore repository, or a recorded capability request to Admission policy.

## Context

A hosted app can need its own admission rule. The decision issue named three routes that could write that rule: the Kore API, the Kore repository, and a recorded capability request to Admission policy. Its brief compared them. owner-main chose the third route, under the owner's delegation of 2026-12-17. The observe check of the Kore repository route is the first step.

Admission policy owns every constraint, and its charter says developers cannot change the admission policy ([Admission policy charter](../CHARTER.md)). A hosted app therefore cannot write its own rule.

This decision compares the three routes as follows.

- The Kore API route makes the Kore API write each rule. It gives one rule two owners, the Kore API and Admission policy. It grants the write right before any proof exists. It also revises two accepted decisions, and the Kore API has no accepted decision for rules. It loses.
- The Kore repository route keeps the write in the Kore repository. It has one owner for each kind of rule. But an app still cannot add its own rule, and the fit with the four-stage model of app flags is an assumption. It loses on the requirement that an app can add its own rule.
- The capability request route, chosen here, gives each rule one owner, Admission policy. Its proof, an offline gator test, needs no cluster write.

[Application admission fails closed during a Gatekeeper outage](0300-application-admission-fails-closed-during-a-gatekeeper-outage.md) fixes what happens when Gatekeeper is down. The webhook fails closed for application namespaces, and it does so for every constraint there, `dryrun` constraints included.

## Decision

- **A hosted app may add its own admission rule.** It asks Admission policy for the rule through a recorded capability request. The app writes no rule. The Kore API holds no write right for admission rules.
- **Admission policy owns every constraint.** That includes the rules that apps ask for. Admission policy writes each app-requested rule and records its stages.
- **This is an exception to the app's own repository.** [Each app requests its desired state from its own repository](../../../principles/platform/app-requests-its-desired-state.md) holds for an app's workload shape. An admission rule is a constraint, not a workload shape. [One owner per resource](../../../principles/platform/one-owner-per-resource.md) puts that constraint with Admission policy. So the app's request for a rule goes to Admission policy, and not to the Kore repository or the Kore API. A later decision names the kind of that request and its intake.
- **The first step is an observe check.** It runs in the app's pipeline. It holds no write right and makes no cluster call.
- **Admission policy writes each rule in observe first.** Observe is the `dryrun` enforcement action. Admission policy proves the rule's logic offline with gator before any cluster sees it. [Gatekeeper policy families ship in audit mode, tested with gator](0017-gatekeeper-policy-families-audit-first.md) requires this.
- **A rule moves to enforce on recorded proof, one environment at a time.** The order is local, then nonprod, then prod. Each stage is its own change, made after its own proof, as [A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md) requires.
- **A rule moves stage by a git change.** Admission policy renders the change. Today, `kore platform up` writes the digest pin into the Argo CD Application on kore-nonprod and kore-prod. Then Argo CD syncs the Application.
- **During a Gatekeeper outage, the platform rule wins.** [Application admission fails closed during a Gatekeeper outage](0300-application-admission-fails-closed-during-a-gatekeeper-outage.md) refuses application creates, updates and namespace activations. That refusal covers the whole application namespace, including the app's rule. So a rule in observe adds no refusal of its own. In normal running, a rule in observe only reports.
- **This decision revises two accepted decisions.**
  - [The application admission gate, closed at the end of the foundation](0054-application-admission-gate-closed-at-foundation.md) says the gate is the one admission constraint, and that only bootstrap writes it. This decision adds app-requested rules as further admission constraints, which Admission policy writes and owns. The gate keeps its single writer and its opening rule, as that decision states. The stage path above governs app-requested rules. The promotion steps of that decision do not.
  - [A repeatable constraint promotion and rollback procedure](0072-constraint-promotion-procedure.md) makes a promotion a file change. Its commands run no cluster call, and `kore platform up` applies the change. This decision keeps the file-change rule and the no-cluster-call rule, except for the one hand cluster call that [A rule that Admission policy writes to a cluster needs owner-main's approval, a live revert round trip and three checks](0311-a-rule-that-admission-policy-writes-to-a-cluster-needs-owner-main-s-approval-a-live-revert-round-trip-and-three-checks.md) names. It extends the procedure to app-requested rules. It stages them local, nonprod, then prod, and Argo CD syncs them. Platform constraints keep the path that that decision states.
- **The cheapest way to undo this decision.** Keep the capability request as a record with no write right. Keep every stage move on the pull request path, where `kore platform up` writes the pin and Argo CD syncs it. A revert then removes the record. A rule that Admission policy has already applied to a cluster stays there after a revert. So the cluster write is one-way, and the owner decides it on its own.

## Rollout and undo

**Today's two hops.** A constraint reaches kore-nonprod and kore-prod in two hops today. The first hop is `kore platform up`, which writes the digest pin into the Argo CD Application. The second hop is Argo CD, which syncs that Application with automated sync. The change-over to Argo CD ownership of each release on nonprod has not run.

**Undo.** A revert returns the pin by the same two hops. An object that Argo CD already created stays, because prune is false.

**Gap.** No git path removes one constraint object today, because [prune is false in the platform-config-delivery chart](../../../../infra/charts/platform-config-delivery/templates/applications.yaml). A hand delete on kore-nonprod or kore-prod is not the answer. Track the gap in [A git path removes one constraint object on kore-nonprod and kore-prod while Argo CD prune stays off](https://github.com/corekraft/kore/issues/6746).

## Consequences

- Admission policy becomes the writer of hosted app rules. Its charter does not yet say so. The charter amendment is a separate change that owner-main makes. This decision changes no charter.
- Admission policy has no lane yet. owner-main starts a lane for Admission policy before anyone writes an app rule.
- The request kind and its intake are not named here. A later decision names them.
- A cluster write of a rule is one-way, as the undo above states.
- The context map still lists [Gatekeeper: the workload-defaults constraint audits the PodDisruptionBudget and the autoscaled replica count](https://github.com/corekraft/kore/issues/2004) as open. That issue closed on 2026-12-13. A separate docs change removes the line.

## Refinement, 2027-01-01: a constraint change reaches the cluster by the platform chart lock of that environment

This refinement replaces the sentence in the decision list item on [A repeatable constraint promotion and rollback procedure](0072-constraint-promotion-procedure.md) that says `kore platform up` applies the change.

Where Argo CD owns the constraint, `kore platform up` does not apply the constraint file. The change reaches the cluster with the platform chart lock of that environment. The pull request merges to `main`. The chart publish makes a new chart that holds the constraint. A new platform chart lock names its digest. `kore platform up` with that lock moves the chart digest in the Argo CD Application, and Argo CD syncs it.

Where `platform-argocd-delivery` is off, `kore platform up` applies the constraint file. The route is in [Where Argo CD owns the constraint](../../../operations/policy-changes.md#where-argo-cd-owns-the-constraint).
