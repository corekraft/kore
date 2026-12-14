---
status: accepted
summary: Refines the closed reserved list of "Recommended decisions go to an advisor, reserved decisions to the owner": behind the decision-llm-size-release flag, the credentials entry releases a question that carries an LLM size word or count and no credential word, where the credential words are the owner's list plus the credential vocabulary of the domains that hold credentials; every other question, and every question with the flag off, keeps today's reserved result.
date: 2026-12-02
last-verified: 2026-12-02
---

# ADR 0206: The reserved matcher releases an LLM size question with no credential word

Source: [`infra/plans/11-agent-delivery-loop.md` § Principles](../../../../infra/plans/11-agent-delivery-loop.md#principles)

Refines: [Recommended decisions go to an advisor, reserved decisions to the owner](0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)

## Context

[Recommended decisions go to an advisor, reserved decisions to the owner](0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md) keeps a closed list of reserved decisions, and its credentials entry
matches the bare word "token" or "tokens". So `decision make` sent a question
about whether a Haiku session past about 100K tokens should be split to the
owner, although no credential is involved. The matcher is the advisor's own
([Recommended decisions go to an advisor, reserved decisions to the owner](0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)), so the owner decided the change on brief #2756 (option D, 2026-12-02):
keep the bare token entry reserved by default, and release a question only when
it is about a size and names no credential.

The first version of the release took the owner's credential words alone. The
brief's hand traces then showed a gap: a credential question that names a
domain term such as OpenBao, which no listed word covers, was released. The
owner chose to close the gap from the domain documents rather than a guessed
list (answer relayed on #2756, 2026-12-02).

## Decision

The credentials entry of `RESERVED_CATEGORIES` in `tools/harness/src/decision/reserved.ts`
releases a question only when the flag `decision-llm-size-release` is on, and only
when that question matches both of these:

- an LLM size word: Haiku, Sonnet, Opus, LLM, model, context, prompt, window,
  budget, input or output, as whole words, or a digit followed by K or
  "tokens" (100K tokens, 100,000 tokens);
- no credential word anywhere in it. The credential words are the owner's list
  (credential, secret, password, api, access, auth, bearer, oauth, gh, github,
  login, identity, rotate, revoke, leak, expire, key, "session token",
  "session cookie") and the domain vocabulary, both held in the regex
  `CREDENTIAL_WORD` in `reserved.ts`. That vocabulary is cited there by source:
  the secrets glossary and charter (OpenBao, seal key, unseal, recovery shares,
  SOPS, token source, rotation marker, service path, suborg store, runtime,
  migration and dynamic credential); the identity glossary and the context map
  (principal, SPIFFE, Keycloak, OIDC, certificate authority); the policy
  glossary (signing key, and service account, its "Controller identity" entry at
  line 55); the images decision [The image trust authority](../../images/decisions/0028-image-trust-authority.md) (cosign, keyless Cosign); and the words the
  owner named that no glossary writes yet (root token, generate-root, KV,
  kubeconfig, app token). The credential words match their inflections, so a
  longer form such as "rotated" or "expiry" still keeps the question reserved.

With the flag off, or when no reader is given, every question keeps today's
result: the spec checks the flag-off result against the pre-change matcher for
every question it samples and for every pair of a fragment pool and a seeded
generated set. The flag is in the flag manifest (`infra/catalog/flags.yaml`, a harness
flag that applies to local, [A flag manifest declares each flag's kind, environments and prerequisites](../../evidence-activation/decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md)) and is off in the local overlay, the only
environment it applies to. A person activates it only after a live outcome is
recorded ([Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md) and `harness flag activate`).

The release applies to the credentials entry only: a released question still
reaches any other reserved category it matches. The LLM size words match exactly,
and the credential words match with their inflections, so a doubt falls on the
side of reserved.

## Consequences

- With the flag on, a question about a session's size, such as whether a Haiku
  session should be split past 100K tokens, is decided by the advisor rather than
  sent to the owner. With the flag off, nothing changes.
- A question with a token count and a credential word, such as "Should the
  Sonnet pane get an OpenBao token?", stays reserved. So does one that names a
  domain term from the vocabulary above. The bare "token" questions with no LLM
  word stay reserved too, as before.
- The gap recorded in the first version of this ADR is closed: "Should the Sonnet
  pane read its OpenBao token from the environment?" stays reserved because
  OpenBao is in the secrets vocabulary.
- The vocabulary is a backstop, not a boundary. A credential question that names
  a store or term no source above writes can still be released. A word added to
  either list is a change to this ADR, and an owner decision when it reaches a
  domain's glossary.
- `decision make` is the only caller that reads the flag, so it is the only path
  that releases a question. The other callers of the matcher (`classify`, `ask`,
  the two-way check of [Product scope and architecture reach the owner as researched, challenged briefs](../../../decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md), and the inbox and verdict routes) keep the
  reserved result. A question released by `decision make` can therefore still be
  routed to the owner elsewhere. That is the fail-closed direction.
