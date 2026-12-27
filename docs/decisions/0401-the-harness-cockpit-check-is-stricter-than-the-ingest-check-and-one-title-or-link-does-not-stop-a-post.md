---
status: accepted
scope: platform
summary: The harness checks each text of a cockpit record more strictly than the ingest does; a refused title gets a fixed text with its number and the post goes on; a github.com issue or pull link outside https://github.com/corekraft/kore/ is left out of its step.
date: 2026-12-24
last-verified: 2026-12-27
---

# ADR 0401: The harness cockpit check is stricter than the ingest check, and one title or link does not stop a post

Source: [`infra/plans/24-undercurrent-cockpit.md`](../../infra/plans/24-undercurrent-cockpit.md)

Refines: [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md)

## Context

The cockpit records hold texts that many sessions write. The harness builds
these records and checks them on the host. The ingest of the BFF checks them
again, for each sender.

A check that refuses one text can stop a whole post. The screen then keeps old
data for every lane and every plan.

## Decision

- **The record holds a fixed text for a refused title, and the post goes on.** A
  fixed text holds the number of the pull request or the ticket. The command
  names the title and the rule. A refused text of a lane or of the factory
  itself still stops the post.
- **The harness leaves a step link out when it is not an allowed link.** The plan
  reader takes only a `https://github.com` issue or pull link as a step link.
  Thus the harness leaves out a link of another github.com owner. The step keeps
  its text. The command names the step and the field, and never prints the link.

  One link stops the snapshot: a link that holds a token fragment (`ghp_`,
  `github_pat_` or `-----BEGIN`). The command then names only its field.
- **The rules are one list.** `apps/undercurrent/schema/text-rules.json` holds
  the rules for the texts and links of the cockpit records, and
  `text-examples.json` beside it holds the examples that test them. The harness
  holds a copy of the list in its folder, and a test holds the two equal. An
  allowed link is an issue, a pull request, an Actions run, a commit or a file
  on main of `https://github.com/corekraft/kore/`.
- **The harness check is stricter than the ingest check.** The harness applies
  the list. A step link follows the bullet above. When a rule refuses a key, the
  harness names the place of that key, and never the key.
- **The ingest applies the same list.** The flag
  `undercurrent.cockpit-text-check` gates the list. While the flag is off, the
  ingest reports the field, the rule and a count, and takes the record. Its
  answers do not change. While the flag is on, the ingest refuses the record. It
  then gives only the place of a key that the layout does not name.
- **The harness and two post workflows refuse at the merge, with no observe
  stage.** The workflow [`cockpit-lane-post.yml`](../../.github/workflows/cockpit-lane-post.yml)
  refuses a lane record through `check-cli.mjs` before it posts. The workflow
  [`cockpit-factory-post.yml`](../../.github/workflows/cockpit-factory-post.yml)
  refuses a factory record through the factory schema before it posts. A check
  that only reports would let the text leave the host.

## Reason

- A title belongs to a pull request or a ticket, and its writer is often not the
  session that posts. One title must not empty the screen.
- The screen shows links of corekraft/kore only. That repository is public. A
  link to another repository can name a repository that is not public. One link
  in one step must not hide every plan.
- The harness refuses a text before it leaves the host, and names the source.
  The writer can then reword it at once. A change of the ingest applies to each
  sender at once, so it goes in stages: first a report, then a refusal.

## Consequences

- A title on the screen can be a fixed text until its writer changes the title.
- A step on the screen can have no link.
- While the flag is off, the harness can refuse a text that the ingest takes. A
  later change removes the flag after its proof on nonprod
  ([One set of rules for the texts and links of the cockpit records](https://github.com/corekraft/kore/issues/8947)).
