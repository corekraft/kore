---
status: accepted
summary: While marker-known-authors is on, a comment's marker counts only when its author is the configured owner as a user or one of the four kore app accounts as a bot, read through the REST user login and type; other comments are dropped before any marker is parsed, and a fetch without author data refuses; this is off until its flag is activated.
date: 2026-12-05
last-verified: 2026-12-11
---

# ADR 0220: A marker counts only from a known account

Source: [`docs/ideas/0130-read-markers-from-known-accounts.md`](https://github.com/corekraft/kore/blob/227178633985a22eed5bcf63b6f27de6fcab7696/docs/ideas/0130-read-markers-from-known-accounts.md)

Parent: [`#3268`](https://github.com/corekraft/kore/issues/3268)

## Context

Several harness readers decide by a marker in an issue comment: a verdict, an answer, a reading, a resume state, a ranking item, an outcome, an approval. They took the marker from any account, so a comment from an account that is neither the owner nor a kore app could steer a route, an answer or an approval dedupe. The readers filtered on the owner's login only in the answer path.

## Decision

While `marker-known-authors` is on in the local overlay (off by default), a comment's marker counts only when its author is:

- the configured `ownerLogin` in `.claude/harness.json`, as type `User`; or
- one of `kore-writer[bot]`, `kore-reviewer[bot]`, `kore-judge[bot]` or `kore-orchestrator[bot]`, as type `Bot`.

The author is read from REST `user.login` and `user.type`, never from GraphQL, which reports a bot without its `[bot]` suffix, and never from `author_association`. `github-actions[bot]` is not trusted. A comment with a null author is ignored. A fetch that carries no author field, or no type field on any author, refuses the command. A run with no configured `ownerLogin` refuses. The filter runs before a marker is parsed, so carried and superseded verdicts and the unreadable verdict count of [A challenger verdict comment that cannot be read counts as doubt](0219-a-challenger-verdict-comment-that-cannot-be-read-counts-as-doubt.md) see only trusted comments.

With the flag off every reader is unchanged.

## Consequences

- A judge that posts through a personal access token, rather than a kore app, is not a trusted account while the flag is on; its comments are ignored by the readers above until the owner adds it to the trusted set by a new decision.
- Owner-only checks, such as the owner's reply on a decision, keep their own login test and are not changed by this decision.
- Activating the flag is a separate decision, made from a recorded outcome, as [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) requires.

## Advisor's note, 2026-12-06

Dated note, 2026-12-06: this decision covers the issue-comment readers that apply the filter: those behind the decision, verdict, answer, reading, triage, resume, ranking, outcome and guardrail request and approval-comment commands that use marker-author trust. Pull request comment and review readers, ledger pollers and reports, some repeat-post checks, and markers in issue or pull request bodies are outside it and are unchanged by the flag.

## Audit note, 2026-12-11

Dated note, 2026-12-11: this audit lists each marker reader in `tools/harness/src` that the flag does not yet cover, as [marker-author: settle the marker readers outside the known-accounts filter before it is turned on](https://github.com/corekraft/kore/issues/3419) asks. The trust and read units under `marker-author` already have specs, which [read markers from known accounts](https://github.com/corekraft/kore/pull/3399) added.

A reader needs the filter when text that any account can write changes an action (a route, an answer, an approval, a merge, a label or a close), or when such text suppresses a required post through a repeat-post check. A reader does not need it when its source is local or repository-controlled, when it checks the owner's login, or when it only feeds a report that a person reads.

Paths in the tables are under `tools/harness/src`.

### Readers the filter already covers

With the flag on, each reader below takes its comments through the trust filter, so it needs no change.

| Reader                                                        | Marker                                             | Covered by                                             |
| ------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| `triage/run.ts`                                               | `kore-triage`                                      | `cli/triage-run-reads.ts`                              |
| `plan/resume.ts`                                              | `plan-resume:state`                                | `cli/plan-resume-gh.ts`, `trustedResumePortsOf`        |
| `decision/markers.ts` readers in the decision default command | decision comments                                  | `readDueDecisions` in `cli/decision-default-reads.ts`  |
| decision answer                                               | decision comments                                  | `trustedBodiesPort` in `cli/decision-answer-decide.ts` |
| decision inbox                                                | decision comments                                  | `cli/decision-inbox-flags.ts`                          |
| decision post, two-way check, verdict rounds                  | decision comments                                  | `trustedCommentsOf` in `cli/decision-post-route.ts`    |
| decision carry                                                | decision comments                                  | `cli/decision-carry.ts`                                |
| decision ask and decision approve-all                         | decision comments                                  | `authoredCommentsOf` in `cli/authored-comments.ts`     |
| `approve/approver.ts`                                         | `harness:auto-approved`, `harness:left-for-person` | `openIssueIo` in `cli/approve-gh.ts`                   |
| `plan/ranking-ask.ts`, `ranking-record.ts`                    | `ranking-ask:item`, `ranking-record:refusal`       | `authoredCommentsOf`                                   |
| `outcome/publish.ts`                                          | `harness outcome record`                           | `authoredCommentsOf` in `cli/outcome-commands.ts`      |
| `guardrail/request.ts`                                        | `guardrail-request`                                | `cli/guardrail-request-ports.ts`                       |
| `decision/advisor-run.ts`                                     | `kore-advisor-start`                               | the due decisions from `readDueDecisions`              |

### Readers that need the filter

Each row needs a fix before the flag turns on. The follow-up tickets at the end group the rows.

| Reader                                                                                    | Source and marker                                               | Why it needs the filter                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli/guardrail-activate-commands.ts`, `guardrail/activate.ts`                             | Raw issue comments; `guardrail-request` and `guardrail-refusal` | The first comment with the request marker may come from any account, and the refusal marker is checked against the same unfiltered list before a post.                                         |
| `cli/guardrail-promote-ports.ts`                                                          | Raw issue comments; `guardrail-promote`                         | A comment from any account with the promote marker stops the required post.                                                                                                                    |
| `ledger/github-owner-actions.ts`                                                          | Raw issue comments; `harness:auto-approved`                     | A comment from any account with the marker removes the owner's label event for that issue from the owner-action record.                                                                        |
| `ledger/github-verdicts.ts`, read by `github-overturns.ts`                                | Raw issue comments; advisor decision line                       | Any account's comment with an advisor decision line becomes a ledger event.                                                                                                                    |
| `judge/send-back.ts` (`hasSentBack`, `sentBackAt`)                                        | Pull request comments; send-back line                           | Any account's comment with the same text stops the judge's send-back post (`cli/judge-send-back-commands.ts`, `session/spawn-judge-conflict.ts`), and sets the time that approval must follow. |
| `judge/light-review.ts`, `lightReview`                                                    | Pull request comments; verdict line                             | Any account's verdict line decides the principles review on a light pull request, so an outside comment can fail a merge gate.                                                                 |
| `judge/review-delta.ts`, `earlierReview`                                                  | Pull request comments; verdict and send-back lines              | Any account's line becomes the earlier review that the principles review receives as input (`judge/review-run.ts`).                                                                            |
| `judge/verdict-trail.ts`                                                                  | Pull request reviews and comments; `judge approve`              | `trusted` matches `kore-judge` after stripping `[bot]`, with no type check, so a user account with that name counts as the judge. Its approvals gate a merge.                                  |
| `judge/checks-review.ts`, `judge/self-change.ts` (verdicts), `judge/expand-step-check.ts` | Pull request or issue comments; verdict line                    | Each matches a configured reviewer's login with no type check. A GraphQL login has no `[bot]` suffix, so the match cannot tell a bot from a user.                                              |
| `judge/self-change.ts` (`readAuthors`), `cli/judge-challenge-command.ts`                  | Pull request body; `loop-change-author`                         | The body belongs to the pull request's author, who may be outside the trusted set. The check must read the author's type.                                                                      |
| `cli/judge-challenge-command.ts`                                                          | Pull request comments; writer marker                            | The writer's comment is found by a text match on any account's comment, and the last match is taken.                                                                                           |
| `queue/exclusion.ts`, `queue/frontier.ts`, `lanes/plan.ts`                                | Issue body; `harness idea sync` marker                          | The marker removes an item from the frontier or the lanes, and the body may have been written by an account outside the trusted set. The check is on the issue's author.                       |

### Readers that do not need the filter

| Reader                                                                                  | Reason                                                                                                                                                           |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `goal/scorecard.ts`, `loop-scorecard-baseline`                                          | Read from the owner-items issue body, which only its author and the repository's maintainers can edit.                                                           |
| `decision/issue-blocks.ts`, `decision/approve-all.ts`                                   | Read from the body of decision issues that the harness opens. An account outside the repository cannot edit such a body, and the block parser reads no comments. |
| `decision/owner-stop.ts`, `cli/owner-stop-gate.ts`                                      | The owner's `hold all` is matched on the owner's login, which the Consequences section above keeps.                                                              |
| `ledger/github-overturns.ts` (`isOwnersReply`), `ledger/github-decision-overturns.ts`   | Owner actions are matched on the owner's login.                                                                                                                  |
| `cli/decision-two-way-digest-reads.ts`                                                  | Feeds a digest that a person reads, so no action follows from it.                                                                                                |
| `kb/*`, `proof/yaml-*`, `ste/check.ts`, `retro/*`, `hook/retro-*`, `products/markup.ts` | Read local or repository-controlled files that no outside account can write.                                                                                     |
| `judge/review-verdict.ts`, `judge/review-verdict-read.ts`                               | Parse text that a reader above hands them. The readers above decide whether it counts.                                                                           |
| `judge/light-path.ts`                                                                   | Names the marker-author path in a list; it reads no marker.                                                                                                      |

### Not traced in this audit

The judge's activation comment port (`judge/activation-run.ts`, `commentBody`) and the declaration lines in pull request bodies (`judge/declaration*.ts`, `cli/pr-body-command.ts`) are not traced. They stay open until a follow-up ticket checks them.

### Follow-up tickets

No ticket below is filed yet. Harness has no command that files an issue with its sender line, so the owner or the main session files them. Each one blocks turning `marker-known-authors` on.

1. Guardrail activate and promote read markers only from known accounts.
2. The ledger owner-action and verdict readers take a marker only from known accounts.
3. The judge's send-back, light-review and review-delta readers take a verdict only from known accounts.
4. The judge's verdict readers check account type, not only login, and the self-change and challenge readers read the author's type.
5. The idea marker is read from an issue body only when its author is a known account.

## Note, 2026-12-24

Dated note: `decision-default-on-silence` is off in local from the merge of [fix(flags): stop the default on silence in local until marker-known-authors is on](https://github.com/corekraft/kore/pull/8971). Verdict comments of any account count until `marker-known-authors` is on. The flag goes on again after that, by its own request.

## Note, 2026-12-24: the judge readers apply the filter

Dated note: this replaces the 2026-12-06 sentence that pull request comment and review readers are unchanged by the flag, for three readers only: `judge/send-back.ts` (`hasSentBack`, `sentBackAt`), `judge/light-review.ts` (`lightReview`) and `judge/review-delta.ts` (`earlierReview`). While `marker-known-authors` is on, they count a verdict or send-back comment only from a trusted account. Their callers apply the same filter: the judge precheck and `queue merge` for a light pull request, `judge send-back`, `review run` with `review-delta` on, and the conflict refusal of `session spawn`. The other rows of the table of readers that need the filter are still open. While the flag is off, every comment counts, as before.
