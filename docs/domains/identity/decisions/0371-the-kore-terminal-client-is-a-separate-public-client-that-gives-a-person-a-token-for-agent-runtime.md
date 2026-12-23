---
status: accepted
summary: A person's terminal gets its own public Keycloak client, kore-terminal, that is device grant only, with the audience agent-runtime, a five-minute access token and refresh tokens on, and the service checks the named person.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0371: The kore-terminal client is a separate public client that gives a person a token for agent-runtime

Source: [`infra/plans/26-access-and-grants.md` § Step 2: Token checks with hand-written grants](../../../../infra/plans/26-access-and-grants.md#step-2-token-checks-with-hand-written-grants)

## Context

A person who opens a terminal into an agent sandbox signs in with the device flow. The token must carry the audience `agent-runtime`, so that the service accepts it. The ticket [feat(identity): a public client of the platform realm gives a person a token for agent-runtime, off](https://github.com/corekraft/kore/issues/8563) asked for a public client for this. Owner-main agreed in principle, with conditions: the device flow only, no secret and no token exchange, the audience `agent-runtime` only, a short token life, the flag off, and a service that checks the named person.

The Kore CLI already has its own public client, `kore-cli`. It has no audience mapper, no token life and no scope set of its own. Adding the `agent-runtime` audience to it would change every token of the CLI. The terminal needs its own claims, life and flag.

## Decision

- The realm `platform` gets one public client, `kore-terminal`, separate from `kore-cli`. It is off by default.
- It uses the device flow only. It has no secret, no standard flow, no direct grant and no token exchange.
- It has one audience mapper, for `agent-runtime`, in the access token only. No other audience goes into its token.
- The access token lives five minutes. Refresh tokens stay on, under the realm's session limits. The client offers no `offline_access`, and no optional scope gives it.
- Its default scopes are `basic` only. A token of a person holds `aud`, `azp`, `sub` and `exp`. It holds no `kore_suborg` claim.
- The service checks the named person, by `azp` and `sub`. The client does not perform that check. The words "each claim that the caller check reads" in the ticket are replaced by these claims. Until the owner right that admits a person by `azp` and `sub` is on `main`, a person gets 401.
- The live proof must show each provider object of the client Ready before anyone turns the client on.

## Consequences

- `kore-cli` keeps its claims, its life and its flag. A change to `kore-terminal` does not reach it, and the reverse holds too.
- The five-minute access token limits what a stolen access token can do. The refresh token lets a terminal keep its session without `offline_access`.
- A person gets 401 from `agent-runtime` until the owner right is on `main`. That is the intended state.
- A change to the claims, the life or the scopes of `kore-terminal` needs a new decision in this domain.
