# Agents have full autonomy, except for money

Agents decide and act on their own, from the idea to each stage of its
activation. This applies to Kore and to each app that Kore hosts. Kore is a
safe way to run your ideas, and it must not bankrupt you. Thus autonomy has
guardrails and one limit.

**The guardrails make each change safe.** Software evolves in small changes,
behind feature flags, and stages limit the blast radius
([A change activates in stages, each on proof](../platform/change-activates-in-stages.md)).
Each gate applies to each agent. When a gate needs consent, the advisor or a
challenged brief gives it.
One recorded exception is stricter: a person or an agent deletes an agent
sandbox with a sign-in or work, or in doubt, only after the owner's yes. See
[Kore installs Agent Substrate from unchanged copies of its upstream files](../../domains/agent-runtime/decisions/0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md).

owner-main decides each change to the live site, by a merge or by a release. The owner is not asked. [owner-main decides each change to the live site, and the owner is not asked](../../domains/platform-releases/decisions/0438-owner-main-decides-each-change-to-the-live-site-and-the-owner-is-not-asked.md) gives the gates.

A recorded exception: the owner still decides four steps ([owner-main decides each change to the live site, and the owner is not asked](../../domains/platform-releases/decisions/0438-owner-main-decides-each-change-to-the-live-site-and-the-owner-is-not-asked.md)). These are deletion of stored data and a step that nobody can take back. These are also a direct action on the live cluster and a real stored token.

**The limit is money.** The owner is the person or the organization that pays.
An agent asks the owner before an action that adds cost:

- to buy something, or to increase spend
- to start a paid service or a subscription
- to sign up for a service, or to open or close an account

If the cost is not known, the agent asks. While it waits, it continues the work
that adds no cost.

Agents can make the limit stricter. Only the owner can make it less strict. The
owner can stop the factory with `hold all`
([The owner keeps only money](../../decisions/0222-the-owner-keeps-only-money.md)).

Part of the [Safety principles](README.md).
