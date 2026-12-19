---
status: proposed
summary: Admission policy writes an app rule to kore-nonprod or kore-prod only after owner-main approves, and moves a rule to enforce only after a live round trip passes on local and three checks pass.
date: 2026-12-18
last-verified: 2026-12-18
---

# ADR 0307: A rule that Admission policy writes to a cluster needs owner-main's approval, a live revert round trip and three checks

Source: [`infra/plans/2-implementation.md` § Platform Bootstrap Completion Gate](../../../../infra/plans/2-implementation.md#platform-bootstrap-completion-gate)

Refines: [A hosted app asks Admission policy for its own admission rule](0305-a-hosted-app-asks-admission-policy-for-its-own-admission-rule.md)

## Context

Owner-main decided these points on 2026-12-18. The decision followed the brief of [Decision: Should a hosted app add its own admission rule, observe it and move it to enforce?](https://github.com/corekraft/kore/issues/6622). [A hosted app asks Admission policy for its own admission rule](0305-a-hosted-app-asks-admission-policy-for-its-own-admission-rule.md) chose the route and the stage order. It did not name the approver of a first write, the proof before enforce, or the checks. This decision names them, so it refines that ADR.

## Decision

- **Local needs no approval.** Admission policy writes a rule on local without an owner approval.
- **The first write on kore-nonprod needs owner-main's approval.** Owner-main approves it on the pull request that bumps the nonprod revision pin.
- **The first write on kore-prod needs owner-main's approval.** Owner-main approves it on the pull request that bumps the prod revision pin.
- **Nonprod comes first.** Prod follows after the lead records the nonprod write.
- **Nobody writes the first app rule to kore-nonprod and kore-prod early.** Early means before [A git path removes one constraint object on kore-nonprod and kore-prod while Argo CD prune stays off](https://github.com/corekraft/kore/issues/6746) closes.
- **No app rule moves to enforce on a real environment (kore-nonprod or kore-prod) until a live revert round trip passes on local.** The round trip moves only a throwaway constraint on the local cluster, and this gate does not cover that step. The round trip runs on local only, because its removal step cannot pass on nonprod or prod until the gap below lands.
- **The round trip writes its throwaway constraint in observe, moves it to enforce and reverts it to observe.** The writer reads each step back from the cluster.
- **The round trip's removal is the one hand delete this decision allows.** It is `kubectl --context kore-local delete` with `--ignore-not-found`, so a rerun is safe, and it runs for a throwaway constraint on local only.
- **The owner of a rule deletes its object by a git change.** After a first write, nobody deletes the object by hand, except the removal step of the local round trip.
- **Each environment passes three checks, in the order local, nonprod and prod.**
  1. The offline gator suite passes.
  2. An audit of up to 14 days shows zero violations.
  3. A recorded check shows no refusal of an action that the rule must allow. A named checker, who is not the rule's writer, runs that check.

Owner-main's approval on the pin pull request is part of the checks for each environment.

## Terms

- **Observe** is the `dryrun` enforcement action, which reports violations and refuses nothing.
- **Enforce** is the `deny` enforcement action, which refuses each action that breaks the rule.
- **Dryrun** is the Gatekeeper enforcement action that records violations without refusing them.
- **Gator** is the Gatekeeper command that runs a rule's offline tests before any cluster sees it.
- **Prune** is the Argo CD setting that deletes a cluster object when git no longer lists it.

## Why owner-main decides

The [reserved list](../../../../tools/harness/src/decision/reserved.ts) names prune under destruction. It also names any action outside the repository, and a cluster write is such an action. Owner-main decides because of that list, not because of a money limit.

## Gap

No git path removes one constraint object on kore-nonprod or kore-prod, because [prune is false in the platform-config-delivery chart](../../../../infra/charts/platform-config-delivery/templates/applications.yaml). [A git path removes one constraint object on kore-nonprod and kore-prod while Argo CD prune stays off](https://github.com/corekraft/kore/issues/6746) tracks the gap. The removal step of the round trip cannot pass on nonprod and prod until that issue lands.

## Reconciling the refined decision

[A hosted app asks Admission policy for its own admission rule](0305-a-hosted-app-asks-admission-policy-for-its-own-admission-rule.md) says a rule moves stage by a git change. Admission policy renders the change, `kore platform up` writes the digest pin into the Argo CD Application, and Argo CD syncs it. The first write of a rule to kore-nonprod or kore-prod happens only after the approvals above. Argo CD makes that write from the pin that `kore platform up` sets, not an agent. The removal step of the local round trip is the one hand cluster call this decision adds.

## Consequences

- A rule that reaches nonprod or prod stays there after a revert, because prune is false.
- The owner of a rule deletes it by a git change, except in the removal step of the local round trip.
