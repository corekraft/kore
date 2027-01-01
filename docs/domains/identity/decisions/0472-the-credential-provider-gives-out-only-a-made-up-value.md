---
status: accepted
summary: The credential provider gives out only a value that starts with made-up-, refuses each other value on each connection with TLS and with no TLS, and has no setting that switches the rule off.
date: 2026-12-29
last-verified: 2026-12-29
---

# ADR 0472: The credential provider gives out only a made-up value

Source: [feat(identity): the credential provider gets its image and chart, off](https://github.com/corekraft/kore/issues/9533)

## Context

The credential provider of [the credential provider lives in its own small Kotlin app that identity owns](0336-the-credential-provider-lives-in-its-own-small-kotlin-app-that-identity-owns.md) reads each worker credential at `secret/data/kore-workers/<suborg>/<grant-name>`, as [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](../../secrets/decisions/0351-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md). The value is in the field `value`.

This rule is wider than rule 8 of the record in [docs(agent-runtime): a marked agent sandbox can have a worker identity with one grant](https://github.com/corekraft/kore/pull/9544), which covers only the header of one marked agent sandbox, with no TLS, in kore-local and kore-nonprod.

## Decision

1. The credential provider gives out a stored value only when it starts with `made-up-`. It refuses each other value on each connection, with TLS and with no TLS.
2. A refusal names the grant and the suborg. It never names the value or a part of it.
3. No setting switches this rule off. A real value needs a new decision record and a code change.
4. The rule holds until a further record permits more.

## Reasons

- The first runs need only to prove the path. A made-up value opens nothing if it leaks.
- A setting can change by mistake. A change of code goes through a review, so the rule has no setting.

## Consequences

- Each of the three fixes names the path `secret/data/kore-workers/<suborg>/<grant-name>` and the field value. The three fixes cover:
  - a grant with no stored value;
  - a stored value that is empty or has a line break;
  - a stored value that does not start with `made-up-`.
- Each fix says that only a person writes this value, as point 12 of the worker credential record in Context says.
- Each fix says that the Secrets product owns that write.
- This record changes nothing about who writes a value.
- A real value waits for a new decision record and a code change.
