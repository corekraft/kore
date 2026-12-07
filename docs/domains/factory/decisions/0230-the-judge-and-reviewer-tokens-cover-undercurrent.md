---
status: accepted
summary: The kore-judge and kore-reviewer App tokens also name corekraft/undercurrent, with their permissions unchanged, by the advisor's decision; both Apps already have access to that repository.
date: 2026-12-07
last-verified: 2026-12-07
---

# ADR 0230: The judge and reviewer tokens cover undercurrent

Source: [`infra/plans/21-undercurrent.md` § The App](../../../../infra/plans/21-undercurrent.md#the-app)

Refines: [Writer panes act as the owner and the judge is an App](0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md), [The judge token gets contents write so the judge lands what it approves](0205-the-judge-token-gets-contents-write-so-the-judge-lands-what-it-approves.md)

## Context

[Writer panes act as the owner and the judge is an App](0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md)
gives the judge a `kore-judge` App token on `kore` only, and
[The judge token gets contents write so the judge lands what it approves](0205-the-judge-token-gets-contents-write-so-the-judge-lands-what-it-approves.md)
adds contents write on `kore`. [Undercurrent](../../../../infra/plans/21-undercurrent.md#the-app)
is a second repository, `corekraft/undercurrent`. The judge approves and lands
its pull requests with `--repo`, and the principles reviewer posts its
reviews, so both tokens must reach it. Without that, those commands are
refused. On 2026-12-06 the owner confirmed that the `kore-judge` and
`kore-reviewer` Apps already have access to `corekraft/undercurrent`. The owner
did not decide this code change. The factory decides credentials and
identities ([The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md)),
and the advisor decided the wider grant on 2026-12-07
([advisor decision](https://github.com/corekraft/kore/issues/3588#issuecomment-7470814844)).

## Decision

- The `kore-judge` and `kore-reviewer` tokens name two repositories, `kore` and
  `corekraft/undercurrent`, from one shared list. Both installations select all
  repositories, so that list is what bounds each token.
- Their permissions do not change. The judge keeps pull requests write,
  contents write and metadata read. The reviewer keeps pull requests write,
  contents read and metadata read.
- The writer and orchestrator tokens stay on `kore`. So does the judge's
  keychain PAT, which is read while the owner-writer flag is off.

## Consequences

- The judge token can now write the contents of `corekraft/undercurrent`, as
  it already can for `kore`. The factory must check whether the rules on that
  repository's main stop a direct push, through the advisor or a challenged
  brief, before the judge lands a pull request there. This record does not
  change those rules.
- A refused mint names the App's installations page, where the App's
  repository access is set, so a missing repository is fixed there rather
  than by rerunning the wizard.
- The two refined records stand on every other point. This record changes only
  which repositories the judge and reviewer tokens cover.
