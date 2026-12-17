# Each domain decides with its own experts

Each domain has its own experts: a
[researcher](../../../.claude/agents/researcher.md), a
[challenger](../../../.claude/agents/challenger.md) and a
[judge](../../../.claude/agents/judge.md). They know the vocabulary, the
invariants and the data of the domain. They bring the bias of the domain, and
that bias makes the platform better in that domain.

The judge decides if a change of the domain is a safe delivery. The advisor
decides each question that is not reserved.

A reserved question, such as the scope of the product or a change of the owner
of a resource, gets a brief. The researcher writes the brief. A challenger on a
different model tests it. A challenger from outside the product also tests it.

That challenger reads only the brief and the context map. It gives a fresh
view. The brief follows
[Product scope and architecture reach the owner as researched, challenged briefs](../../decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md).

The factory then decides the question. The advisor decides it, or the brief
takes its recommended default. Only a question of money goes to the owner
([The owner keeps only money](../../decisions/0222-the-owner-keeps-only-money.md),
[Agents have full autonomy, except for money](../safety/agents-have-autonomy-except-for-money.md)).

Part of the [Platform principles](README.md).
