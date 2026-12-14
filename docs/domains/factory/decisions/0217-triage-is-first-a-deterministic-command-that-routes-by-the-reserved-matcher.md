---
status: accepted
summary: The first triage step behind loop-triage is a deterministic command that infers no shape or product label and sends an issue to the owner on any reserved category of the decision matcher, which is wider than a hard limit; this refines "The delivery loop improves itself inside an owner charter"'s triage rule until a session proposes labels and the charter matcher is wired in.
date: 2026-12-04
last-verified: 2026-12-05
---

# ADR 0217: Triage is first a deterministic command that routes by the reserved matcher

Source: [`infra/plans/12-self-improving-loop.md` § Purpose](../../../../infra/plans/12-self-improving-loop.md#purpose)

Refines: [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), rule 8 of Inside the charter

## Context

Rule 8 of Inside the charter in [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) says that a scheduled triage session
labels each `needs-triage` issue with its shape and product, and sends an
issue to the owner only when it touches a hard limit.

The first step (#3276) must triage without a new agent role. When it was
built, the decision matcher knew only the reserved list of [Recommended decisions go to an advisor, reserved decisions to the owner](0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md). The
charter matcher that knows the hard limits is separate work (#3303).

## Decision

Dated note, 2026-12-04, for the step behind `loop-triage`:

1. `harness triage run` is a deterministic command, not a session. It adds the
   shape label a **Shape:** line names, and infers no other label. An issue
   that lacks a shape or product label keeps `needs-triage` with a comment
   that says why.
2. It sends an issue to the owner when the title or body matches a reserved
   category of the decision matcher ([Recommended decisions go to an advisor, reserved decisions to the owner](0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)). That list is wider than the
   hard limits of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) in some places and narrower in others. The help
   and the issue comment say "reserved category".
3. A session that proposes the missing labels is added by #3307 (PR #3313).
4. The command moves to the charter matcher when #3303 lands.

Rule 8 of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) stays the target.

## Consequences

- With `loop-triage` on before item 4, issues reach the owner that touch no
  hard limit. Keep the flag off until then.
- A hard limit that no reserved pattern covers can pass to `ready-for-agent`
  until item 4.

## Advisor's note, 2026-12-05

Dated note, 2026-12-05: #3303 has merged, but item 4 is not done: harness triage run still routes by the reserved matcher. loop-triage is on in local since #3353, under the owner waiver on #3268, although Consequences says to keep it off until item 4. Both effects named there are therefore possible now: an issue that touches no hard limit can reach the owner, and a hard limit that no reserved pattern covers can pass to ready-for-agent. The second is an open defect, not an accepted trade-off. #3355 does item 4.

## Dated note, 2026-12-05

Item 4 is done by #3355 (PR #3364). `harness triage run` routes by the charter
matcher while `decision-charter-matcher` is on in the local overlay, and by the
reserved list while it is off. The status, the Decision and the Consequences
above are unchanged.
