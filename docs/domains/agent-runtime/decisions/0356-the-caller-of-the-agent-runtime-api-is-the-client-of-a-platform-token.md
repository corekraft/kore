---
status: accepted
summary: The caller of the agent-runtime API is the azp of a token of the realm platform for the audience agent-runtime, its suborg is the fixed claim kore_suborg, and the session name goes only to the audit.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0356: The caller of the agent-runtime API is the client of a platform token

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [Agents have their own identity for each role and act for a person only by token exchange](../../identity/decisions/0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md)

## Context

The API of agent-runtime must know who calls, and a lane agent has no person
behind it. An advisor decided
[the token form](https://github.com/corekraft/kore/issues/8457#issuecomment-7983018052).

## Decision

- The realm `platform` issues the token on a client credentials request, for the
  audience `agent-runtime` and for 5 minutes. The client declaration sets this.
- The service checks the signature, the issuer, the audience and the expiry.
- The caller id is the claim `azp` alone, and the suborg is the claim
  `kore_suborg`. The service refuses a token that misses one of the two.
- The claim `kore_session` goes only to the audit. The service does not require
  it, because [the session name mapper](https://github.com/corekraft/kore/issues/7432)
  is not in place. A caller steers no agent sandbox.

The reason: a caller id that holds the session name changes with that name, and
the caller then loses sight of its agent sandboxes.

## Consequences

- Two lanes of one role are one caller, a temporary bridge only. Decide this
  again before the second lane moves to an agent sandbox.
- `kore_suborg` is not a grant. Reach to a different suborg needs a grant check.
- The rule on `azp` needs token exchange off for these clients. With it on, the
  service reads the token of a person as the agent. No real client can exist
  before [the switch that turns it off](https://github.com/corekraft/kore/pull/8507)
  merges.
- The service checks a token offline. So a token of a disabled client stays good
  for up to 5 minutes.
