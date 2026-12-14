# Each domain decides with its own experts

Each domain has its own experts: a
[researcher](../../../.claude/agents/researcher.md), a
[challenger](../../../.claude/agents/challenger.md) and a
[judge](../../../.claude/agents/judge.md). They know the vocabulary, the
invariants and the data of the domain. They bring the bias of the domain, and
that bias makes the platform better in that domain.

The researcher writes a brief for a decision of the domain. A challenger on a
different model tests the brief. The judge decides if a change of the domain is
a safe delivery.

A decision that is hard to undo also goes to a challenger from outside the
domain. That challenger reads only the brief and the context map. It gives a
fresh view. The rule comes from
[Product scope and architecture reach the owner as researched, challenged briefs](../../decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md).

Part of the [Platform principles](README.md).
