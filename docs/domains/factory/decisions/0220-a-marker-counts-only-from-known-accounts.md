---
status: accepted
summary: While marker-known-authors is on, a comment's marker counts only when its author is the configured owner as a user or one of the four kore app accounts as a bot, read through the REST user login and type; other comments are dropped before any marker is parsed, and a fetch without author data refuses; this is off until its flag is activated.
date: 2026-12-05
last-verified: 2026-12-06
---

# ADR 0220: A marker counts only from a known account

Source: [`docs/ideas/0130-read-markers-from-known-accounts.md`](../../../ideas/0130-read-markers-from-known-accounts.md)

Parent: [`#3268`](https://github.com/corekraft/kore/issues/3268)

## Context

Several harness readers decide by a marker in an issue comment: a verdict, an answer, a reading, a resume state, a ranking item, an outcome, an approval. They took the marker from any account, so a comment from an account that is neither the owner nor a kore app could steer a route, an answer or an approval dedupe. The readers filtered on the owner's login only in the answer path.

## Decision

While `marker-known-authors` is on in the local overlay (off by default), a comment's marker counts only when its author is:

- the configured `ownerLogin` in `.claude/harness.json`, as type `User`; or
- one of `kore-writer[bot]`, `kore-reviewer[bot]`, `kore-judge[bot]` or `kore-orchestrator[bot]`, as type `Bot`.

The author is read from REST `user.login` and `user.type`, never from GraphQL, which reports a bot without its `[bot]` suffix, and never from `author_association`. `github-actions[bot]` is not trusted. A comment with a null author is ignored. A fetch that carries no author field, or no type field on any author, refuses the command. A run with no configured `ownerLogin` refuses. The filter runs before a marker is parsed, so carried and superseded verdicts and the unreadable verdict count of ADR 0219 see only trusted comments.

With the flag off every reader is unchanged.

## Consequences

- A judge that posts through a personal access token, rather than a kore app, is not a trusted account while the flag is on; its comments are ignored by the readers above until the owner adds it to the trusted set by a new decision.
- Owner-only checks, such as the owner's reply on a decision, keep their own login test and are not changed by this decision.
- Activating the flag is a separate decision, made from a recorded outcome, as ADR 0215 requires.

## Advisor's note, 2026-12-06

Dated note, 2026-12-06: this decision covers the issue-comment readers that apply the filter: those behind the decision, verdict, answer, reading, triage, resume, ranking, outcome and guardrail request and approval-comment commands that use marker-author trust. Pull request comment and review readers, ledger pollers and reports, some repeat-post checks, and markers in issue or pull request bodies are outside it and are unchanged by the flag.
