---
status: accepted
summary: The cockpit publisher takes the done state of each plan ticket from GitHub with a tick-box fallback, treats a missing blocker as unknown, holds bounded read limits, and adds no flag.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0486: The cockpit publisher takes the state of each plan ticket from GitHub, not from a box that a person ticks

Source: [feat(cockpit): the publisher takes the state of each plan ticket from GitHub, not from a box that a person ticks][issue-6086]

Refines: [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots][decision-0281]

[issue-6086]: https://github.com/corekraft/kore/issues/6086
[decision-0281]: ../../../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md
[decision-0401]: ../../../decisions/0401-the-harness-cockpit-check-is-stricter-than-the-ingest-check-and-one-title-or-link-does-not-stop-a-post.md

## Context

[Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots][decision-0281] sets the publisher and its snapshot. [The harness cockpit check is stricter than the ingest check, and one title or link does not stop a post][decision-0401] sets the cockpit check. The publisher took the done state of each plan ticket from the tick box of the plan. A ticket that a person closed on GitHub then kept a wrong state until a person ticked the box.

This record refines [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md). It changes the done state of a plan step. The done state now comes from the GitHub ticket state, with the tick box as fallback. [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots][decision-0281] used the tick box. A ticket that a person closed on GitHub kept a wrong state until a person ticked the box.

This record uses [The harness cockpit check is stricter than the ingest check, and one title or link does not stop a post](../../../decisions/0401-the-harness-cockpit-check-is-stricter-than-the-ingest-check-and-one-title-or-link-does-not-stop-a-post.md) without change. It does not refine that record.

## Decision

1. A ticket closed as completed counts as done under an open tick box. A ticket closed as not planned or still open does not count as done.
2. The publisher reads the plan ticket state and the blocked-by links from GitHub with `GITHUB_TOKEN` and `fetch`. It sends one GraphQL query with aliases for up to 50 tickets to `https://api.github.com/graphql`. The query asks each `issue(number)` for `state`, `stateReason` and `blockedBy(first: 50)`. The answer holds `totalCount`, `pageInfo.hasNextPage` and `nodes` with each blocker `url`, `state` and `stateReason`. The token goes only to `api.github.com`. A `hasNextPage` of true on the blocked-by links makes the blockers unknown.
3. A blocker that is missing in the facts is unknown. The step stays blocked with the reason `blocked-by links unknown`. A completed blocker does not block. A free item stays free.
4. A failed GitHub read warns on stderr and uses the tick box for that ticket. The dry-run path stays offline and reads no ticket.
5. The read sends one request at a time. It reads at most 50 tickets in one request. One request has 10 s, and all requests have 60 s. The reader does not retry.
6. The change adds no flag. It is a read-only read with the tick-box fallback.

[feat(cockpit): the publisher takes the state of each plan ticket from GitHub, not from a box that a person ticks][issue-6086] asks for no flag.

## Reasons

- The ticket state lives on GitHub, and a tick box is one more thing for a person to keep in step. The tick box stays as the fallback so the publisher keeps working when the read fails.
- The publisher already sends the snapshot to the BFF. The read adds no write and no new authority.
- A missing blocker fact cannot prove that the step is free. The step keeps the blocked state and names the missing links, so a person can repair the read.
- A failed read warns on stderr and keeps the tick box, so a network failure does not stop the post or hide the old state.
- The rate limit for `GITHUB_TOKEN` is 1,000 requests per hour per repository ([Rate limits for the REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#primary-rate-limit-for-github_token-in-github-actions)). The old REST read made 195 requests for one post. The batched GraphQL read makes 2 requests for one post, so the read stays within the limit.
- The read limits bound the time and load of one post, so a slow GitHub cannot hold the publisher open.
- The change adds no flag. This is an exception to [A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md). The change corrects what the page shows. It starts nothing and stores nothing that the next post does not replace. A flag would keep the wrong state on the page and add a second path to remove. The proof before the merge and the read of the first post after the merge take the place of the stages. The way back is a revert.
- The fallback to the tick box is an exception to [fail closed](../../../principles/platform/fail-closed.md). The publisher cannot prove that state. The page only shows progress and allows no action, and a stopped post would hide the state of all other steps. A warning on stderr says how many tickets used the tick box, and why.

## Consequences

- The publisher needs `GITHUB_TOKEN` to read ticket states and blocked-by links. Without the token or the network, a post warns and uses the tick box.
- One post reads 94 tickets in the plans, 2 requests, 101 facts. So the read uses only a small part of the 1,000 requests per hour for `GITHUB_TOKEN`.
- The dry-run path reads no ticket and stays offline.
- A plan ticket that a person closes as completed turns done without a ticked box.
- A ticket with more than 50 blocked-by links keeps its state. The publisher marks its step blocked with the reason `blocked-by links unknown`.
- The ticket facts keep the same one-step snapshot difference: the step `Backup Before Sole Proof`, in `infra/plans/24-undercurrent-cockpit.md` is `blocked` instead of `later`.
- A change to the read, the fallback or the limits needs a new record that refines this one.
