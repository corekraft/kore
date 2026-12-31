---
status: accepted
summary: The cockpit publisher takes the done state of each plan ticket from GitHub with a tick-box fallback, treats a missing blocker as unknown, holds bounded read limits, and adds no flag.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0486: The cockpit publisher takes the state of each plan ticket from GitHub, not from a box that a person ticks

Source: [feat(cockpit): the publisher takes the state of each plan ticket from GitHub, not from a box that a person ticks](https://github.com/corekraft/kore/issues/6086)
Refines: [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md)

## Context

[Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md) sets the publisher and its snapshot. [The harness cockpit check is stricter than the ingest check, and one title or link does not stop a post](../../../decisions/0401-the-harness-cockpit-check-is-stricter-than-the-ingest-check-and-one-title-or-link-does-not-stop-a-post.md) sets the cockpit check that the publisher uses. The publisher took the done state of each plan ticket from the tick box of the plan, so a ticket that a person closed on GitHub kept a wrong state until a person ticked the box.

This record refines [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md). It changes the done state of a plan step. The done state now comes from the GitHub ticket state, with the tick box as fallback. Record 0281 took the done state from the tick box. A ticket that a person closed on GitHub kept a wrong state until a person ticked the box.

This record uses [The harness cockpit check is stricter than the ingest check, and one title or link does not stop a post](../../../decisions/0401-the-harness-cockpit-check-is-stricter-than-the-ingest-check-and-one-title-or-link-does-not-stop-a-post.md) without change. It does not refine that record.

## Decision

1. A ticket closed as completed counts as done under an open tick box. A ticket closed as not planned or still open does not count as done.
2. The publisher reads the plan ticket state and the blocked-by links from GitHub with `GITHUB_TOKEN` and `fetch`. Next links stay only on api.github.com.
3. A blocker that is missing in the facts is unknown. The step stays blocked with the reason `blocked-by links unknown`. A completed blocker does not block. A free item stays free.
4. A failed GitHub read warns on stderr and uses the tick box for that ticket. The dry-run path stays offline and reads no ticket.
5. The read holds at most 8 requests in flight, 10 s for one request, and 60 s in all.
6. The change adds no flag. It is a read-only read with the tick-box fallback, and ticket 6086 asks for the read without a flag.

## Reasons

- The ticket state lives on GitHub, and a tick box is one more thing for a person to keep in step. The tick box stays as the fallback so the publisher keeps working when the read fails.
- The publisher already sends the snapshot to the BFF. The read adds no write and no new authority.
- A missing blocker fact cannot prove that the step is free. The step keeps the blocked state and names the missing links, so a person can repair the read.
- A failed read warns on stderr and keeps the tick box, so a network failure does not stop the post or hide the old state.
- The read limits bound the time and load of one post, so a slow GitHub cannot hold the publisher open.
- The change adds no flag, because ticket 6086 asks for the read without a flag.

## Consequences

- The publisher needs `GITHUB_TOKEN` to read ticket states and blocked-by links. Without the token or the network, a post warns and uses the tick box.
- The dry-run path reads no ticket and stays offline.
- A plan ticket that a person closes as completed turns done without a ticked box.
- A change to the read, the fallback or the limits needs a new record that refines this one.
