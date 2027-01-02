---
status: accepted
summary: Five kinds of step wait for the user, and no agent or tool takes them alone.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0530: Only the user accepts a weaker rule, a new right or a new secret, and only the user stops, starts or skips a gate

Source: [`infra/plans/30-agent-factory.md` § Records](../../../../infra/plans/30-agent-factory.md#records-decisions)

Refines: [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md) and [owner-main decides each change to the live site, and the owner is not asked](../../platform-releases/decisions/0438-owner-main-decides-each-change-to-the-live-site-and-the-owner-is-not-asked.md)

## Context

The factory merges changes with no person in the loop. Some steps can still change what reaches users or who can act. The principle [Agents have full autonomy, except for money](../../../principles/safety/agents-have-autonomy-except-for-money.md) leaves money to the user. The plan names the other steps that need the user. This record refines both linked records: the owner also decides the steps below. The principle text stays as it is in this change, because the plan names no slice that changes it yet.

## Decision

Five kinds of step wait for the user. No agent and no tool takes them alone.

1. A weaker rule. A change that makes a workflow or a ruleset weaker than main waits for the user. A stricter rule passes.
2. A new right. A change that gives a new right waits for the user.
3. A new secret. A change that adds a new secret waits for the user.
4. The stop or the start of the merges. Only the user stops the merges and starts them again.
5. The skip of one gate. Only the user skips one gate for one change. An agent that asks for this gets a refusal.

The plan also names two live steps. Each one waits for the word of the user first.
They are the removal of the merge key from the machine of the agents and the fixed version of production.

## Consequences

- A change in one of these kinds waits, and it does not merge on its own. This costs time for those changes only. Changes of the other kinds keep the five-minute goal.
- A check that finds a weaker rule must name it, so that the user can decide.
