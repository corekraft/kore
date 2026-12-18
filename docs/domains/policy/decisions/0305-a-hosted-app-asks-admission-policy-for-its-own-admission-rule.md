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
- **A rule moves stage by a git change.** Admission policy renders the change, and Argo CD syncs it. No agent writes to a cluster. This decision adds no new cluster call.
- **During a Gatekeeper outage, the platform rule wins.** [Application admission fails closed during a Gatekeeper outage](0300-application-admission-fails-closed-during-a-gatekeeper-outage.md) refuses application creates, updates and namespace activations. That refusal covers the whole application namespace, including the app's rule. So a rule in observe adds no refusal of its own. In normal running, a rule in observe only reports.
- **This decision revises two accepted decisions.**
  - [The application admission gate, closed at the end of the foundation](0054-application-admission-gate-closed-at-foundation.md) says the gate is the one admission constraint, and that only bootstrap writes it. This decision adds app-requested rules as further admission constraints, which Admission policy writes and owns. The gate keeps its single writer and its opening rule, as that decision states. The stage path above governs app-requested rules. The promotion steps of that decision do not.
  - [A repeatable constraint promotion and rollback procedure](0072-constraint-promotion-procedure.md) makes a promotion a file change. Its commands run no cluster call, and `kore platform up` applies the change. This decision keeps the file-change rule and the no-cluster-call rule. It extends the procedure to app-requested rules. It stages them local, nonprod, then prod, and Argo CD syncs them. Platform constraints keep the path that that decision states.
- **The cheapest way to undo this decision.** Keep the capability request as a record with no write right. Keep every stage move on the pull request path with no cluster call. A revert then removes the record. A rule that Admission policy has already applied to a cluster stays there after a revert. So the cluster write is one-way, and the owner decides it on its own.

## Rollout, checks and undo

**Today's two hops.** A constraint reaches kore-nonprod in two hops today. The first hop is `kore platform up`, which writes the digest pin into the Argo CD Application. The second hop is Argo CD, which syncs that Application with automated sync. The change-over to Argo CD ownership of each release on nonprod has not run.

**Who deletes an object.** After a first write, the owner of the rule deletes the object by a git change. Nobody deletes it by hand.

**Terms.** Observe is the `dryrun` enforcement action, which reports violations and refuses nothing. Enforce is the `deny` enforcement action, which refuses each action that breaks the rule. Dryrun is the Gatekeeper enforcement action that records violations without refusing them. Gator is the Gatekeeper command that runs a rule's offline tests before any cluster sees it. Prune is the Argo CD setting that deletes a cluster object when git no longer lists it.

**Why owner-main decides.** The [reserved list](../../../../tools/harness/src/decision/reserved.ts) names prune under destruction, and it names any action outside the repository. A cluster write is such an action. It is not a money limit.

**Approval path.** Local needs no approval. The first write on nonprod needs approval of owner-main, and so does the first write on prod. Attach each approval to the pull request that bumps that environment's revision pin. Nonprod comes first, and prod follows after the lead records the nonprod write.

**Move to enforce.** No move happens anywhere until a live revert round trip passes on local. The round trip writes the rule in observe, moves it to enforce, reverts it to observe, and removes it from git. The writer reads each step back from the cluster.

**Checks.** Each environment passes these checks, in the order local, nonprod and prod. The offline gator suite passes. An audit of up to 14 days shows zero violations. A recorded check shows no refusal of an action that the rule must allow. A named checker, who is not the rule's writer, runs that check. Owner-main approves on the pin pull request.

**Undo.** A revert returns the pin by the same two hops. An object that Argo CD already created stays, because prune is false.

**Gap.** No git path removes one constraint object today, because [prune is false in the platform-config-delivery chart](../../../../infra/charts/platform-config-delivery/templates/applications.yaml). A hand delete is not the answer. Track the gap in [A git path removes one constraint object on kore-nonprod and kore-prod while Argo CD prune stays off](https://github.com/corekraft/kore/issues/6746).

## Consequences

- Admission policy becomes the writer of hosted app rules. Its charter does not yet say so. The charter amendment is a separate change that owner-main makes. This decision changes no charter.
- Admission policy has no lane yet. owner-main starts a lane for Admission policy before anyone writes an app rule.
- The request kind and its intake are not named here. A later decision names them.
- A cluster write of a rule is one-way, as the undo above states.
- The context map still lists [Gatekeeper: the workload-defaults constraint audits the PodDisruptionBudget and the autoscaled replica count](https://github.com/corekraft/kore/issues/2004) as open. That issue closed on 2026-12-13. A separate docs change removes the line.
