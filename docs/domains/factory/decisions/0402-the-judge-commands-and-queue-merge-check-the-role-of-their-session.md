---
status: accepted
summary: The judge commands and queue merge check the role of their session; with the flag off the check reports, and refuses in two cases.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0402: The judge commands and queue merge check the role of their session

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [A merge waits while main is red, and only a rerun or a repair pull request clears the red state](0267-a-merge-waits-while-main-is-red-and-only-a-rerun-or-a-repair-pull-request-clears-the-red-state.md)

## Context

A judge merges, approves and sends back a pull request. The product lead lands pull requests with `harness queue merge`. Each of these commands can change a pull request. A session with another role must not run them.

The check goes into the three landing paths that the record above names, so that no session with a wrong role lands a pull request. Before the squash or the release merge, `judge merge` asks for a judge and `queue merge` asks for the product lead.

## Decision

`harness judge merge`, `harness judge approve`, `harness judge send-back` and `harness queue merge` check the role of their session.

1. The check looks at each claude process above the command. It reads the role and the name from the start environment of that process. The newest launch record of that name must have the same role.
2. `judge merge`, `judge approve` and `judge send-back` need the role `judge`. `queue merge` needs the role `product-lead`. It checks before it changes anything and again before the merge. A dry run needs no role.
3. `judge send-back` also runs when no claude process is above it.
4. A fact that the check cannot read, or that is missing, refuses the command.
5. The check refuses macOS.

The check guards against a session that uses the wrong role by mistake; it is not a protection against one that sets out to avoid it.

The check is behind the harness flag `judge-role-check`. With the flag off, the check refuses no role. It writes one line to stderr and one `judge.role-check` event to the ledger of the main checkout. The event names the act, the role or the cause, and the answer to the question "would the check refuse?". Outside the two cases below, an error of the check does not stop the command.

Two cases refuse with the flag on or off. In the first case, the check finds no main checkout. In the second case, the check cannot read the local flag overlay of the main checkout. In both cases, nobody can tell whether the flag is on. They are the exception to the observe stage, in which the check only reports: they refuse before any report is written, because nobody can tell whether the flag is on. An unexpected error is reported as check failed with its message: with the flag off the check reports it, with the flag on it refuses, and an error while the main checkout or the overlay is read refuses with the flag on or off, so none is hidden. With the flag on, no run writes a `judge.role-check` event. With the flag off, each run of `judge merge`, `judge approve` or `judge send-back` that reaches the check writes one, so a rerun writes a second one: the event is an audit record of each run, not a change that a retry repeats. A `queue merge` without `--dry-run` writes one event when it starts and a second one before the merge when it lands a pull request. While that file is broken, a repair in a worktree cannot merge: put the last readable version back in the main checkout first.

A product lead starts with `harness session spawn`, so that it has a launch record. Until the ticket below lands, `session spawn` does not set the auto-compact window of the lead. The open ticket, [Set the auto compact window in harness session exec only for leads, grillers, answerers and judges](https://github.com/corekraft/kore/issues/6901), sets 250000 tokens for a lead.

## Consequences

- Run these commands from the main checkout or from a worktree of it.
- A session with no launch record cannot run these commands with the flag on.
- Before the flag turns on, [the lead documents name who lands and who merges when judge-role-check is on](https://github.com/corekraft/kore/issues/9020).
