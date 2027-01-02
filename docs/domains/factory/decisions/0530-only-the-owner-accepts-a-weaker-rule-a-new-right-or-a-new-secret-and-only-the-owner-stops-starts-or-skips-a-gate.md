---
status: accepted
summary: Five kinds of step wait for the owner, and no agent or tool takes them alone.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0530: Only the owner accepts a weaker rule, a new right or a new secret, and only the owner stops, starts or skips a gate

Source: [`infra/plans/30-agent-factory.md` § Records](../../../../infra/plans/30-agent-factory.md#records-decisions)

Refines: [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md) and [owner-main decides each change to the live site, and the owner is not asked](../../platform-releases/decisions/0438-owner-main-decides-each-change-to-the-live-site-and-the-owner-is-not-asked.md)

## Context

The factory merges changes with no person in the loop. Some steps can still change what reaches users or who can act. The principle [Agents have full autonomy, except for money](../../../principles/safety/agents-have-autonomy-except-for-money.md) leaves money to the owner, and it names four steps without cost that the owner decides. The plan names the other steps that need the owner.

This record refines both linked records: the owner also decides the steps below. The principle does not name the five kinds below, so the principle and this record disagree until a change edits the principle. The plan lists that principle among the decisions it changes, but no slice of the plan lists the principle file. This change does not edit the principle for that reason. The disagreement stands until [Agent Factory Records: align the autonomy principle with the merge records](https://github.com/corekraft/kore/issues/10294) changes the file.

## Decision

Five kinds of step wait for the owner. No agent and no tool takes them alone.

1. A weaker rule. A change that makes a workflow or a ruleset weaker than main waits for the owner. A stricter rule passes.
2. A new right. A change that gives a new right waits for the owner.
3. A new secret. A change that adds a new secret waits for the owner.
4. The stop or the start of the merges. Only the owner stops the merges and starts them again.
5. The skip of one gate. Only the owner skips one gate for one change. An agent that asks for this gets a refusal.

The plan also names two live steps. Each one waits for the word of the owner first.
They are the removal of the merge key from the machine of the agents and the fixed version of production.

## Consequences

- A change in one of these kinds waits, and it does not merge on its own. This costs time for those changes only. Changes of the other kinds keep the five-minute goal.
- A check that finds a weaker rule must name it, so that the owner can decide.
