---
status: accepted
summary: A client with the audience agent-runtime has standard token exchange off, so it acts for no person; a client that must act for a person needs a new decision.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0353: An agent client with the audience agent-runtime has standard token exchange off

Source: [`infra/plans/26-access-and-grants.md` § Decisions](../../../../infra/plans/26-access-and-grants.md#decisions)

Refines: [Standard token exchange goes ahead, and the session claim comes from a custom mapper in nonprod and prod](0320-standard-token-exchange-goes-ahead-and-the-session-claim-comes-from-a-custom-mapper-in-nonprod-and-prod.md)

## Context

The earlier decision is [Agents have their own identity for each role and act for a person only by token exchange](0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md). It gives each agent role its own client. It says that an agent acts for a person only by token exchange.

[Standard token exchange goes ahead, and the session claim comes from a custom mapper in nonprod and prod](0320-standard-token-exchange-goes-ahead-and-the-session-claim-comes-from-a-custom-mapper-in-nonprod-and-prod.md) is the decision that this record refines. It turns standard token exchange on for the agent clients. This record refines it for the clients with the audience `agent-runtime`.

Owner-main's approval comment on [the first agent-client pull request](https://github.com/corekraft/kore/pull/8492#issuecomment-7984133394), point 1, says that the approved bridge permits a token for `agent-runtime` only.

## Decision

- An agent client with the audience `agent-runtime` has standard token exchange off.
- Such a client acts for no person. A client that must act for a person needs a new decision.
- An agent client without the audience does not change. It keeps standard token exchange on. The decision [Standard token exchange goes ahead, and the session claim comes from a custom mapper in nonprod and prod](0320-standard-token-exchange-goes-ahead-and-the-session-claim-comes-from-a-custom-mapper-in-nonprod-and-prod.md) sets that.
- The reason is the one that [the first agent-client pull request](https://github.com/corekraft/kore/pull/8492#issuecomment-7984133394) gives in its point 1: the approved bridge permits a token for `agent-runtime` only.

## Consequences

- The chart of the platform Keycloak renders standard token exchange off for each agent client with the audience `agent-runtime`. [The pull request that renders this setting](https://github.com/corekraft/kore/pull/8507) does that.
- This decision allows no client that must act for a person and has the audience `agent-runtime`. Such a client needs a new decision first.
