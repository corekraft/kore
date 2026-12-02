---
status: accepted
summary: Refines the closed reserved list of ADR 0120: the credentials entry releases a question that carries an LLM size word or count and no credential word, so a question about a session's size is decided rather than sent to the owner; every credential question stays reserved.
date: 2026-12-02
last-verified: 2026-12-02
---

# ADR 0206: The reserved matcher releases an LLM size question with no credential word

Source: [`infra/plans/11-agent-delivery-loop.md` § Principles](../../../../infra/plans/11-agent-delivery-loop.md#principles)

Refines: ADR 0120

## Context

ADR 0120 keeps a closed list of reserved decisions, and its credentials entry
matches the bare word "token" or "tokens". So `decision make` sent a question
about whether a Haiku session past about 100K tokens should be split to the
owner, although no credential is involved. The matcher is the advisor's own
(ADR 0120), so the owner decided the change on brief #2756 (option D, 2026-12-02):
keep the bare token entry reserved by default, and release a question only when
it is about a size and names no credential.

## Decision

The credentials entry of `RESERVED_CATEGORIES` in `tools/harness/src/decision/reserved.ts`
releases a question that matches both of these:

- an LLM size word: Haiku, Sonnet, Opus, LLM, model, context, prompt, window,
  budget, input or output, as whole words, or a digit followed by K or
  "tokens" (100K tokens, 100,000 tokens);
- no credential word anywhere in it: credential, secret, password, api, access,
  auth, bearer, oauth, gh, github, login, identity, rotate, revoke, leak,
  expire, key, "session token" or "session cookie". The credential words also
  match their inflections, so a longer form such as "rotated" or "expiry" still
  keeps the question reserved.

Every other question keeps today's result. The release applies to the
credentials entry only: a released question still reaches any other reserved
category it matches. The LLM size words match exactly, and the credential words
match with their inflections, so a doubt falls on the side of reserved.

## Consequences

- A question about a session's size, such as whether a Haiku session should be
  split past 100K tokens, is decided by the advisor rather than sent to the owner.
- A question with a token count and a credential word, such as "Should the
  Haiku session rotate its key once it passes 100K tokens?", stays reserved.
  The bare "token" questions with no LLM word stay reserved too, as before.
- The list is still closed, and a word added to either side is a change to this
  ADR. The rule is a backstop: the words are checked against the text, not the
  asker's purpose, so a credential question that names a model and a credential
  store outside the list can be released. Known gap, recorded for the owner: "Should the
  Sonnet pane read its OpenBao token from the environment?" has an LLM word and
  no listed credential word, so it is released. Adding a store name such as
  OpenBao to the credential words would close it; that is an owner decision.
- The matcher's other callers (`classify`, `ask`, the two-way check of ADR 0191,
  and the inbox and verdict routes) read the same result, so they release the
  same questions.
