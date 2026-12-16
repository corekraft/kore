---
status: active
summary: The terms of the Undercurrent cockpit, the glanceable view of each registered service: its snapshot, publisher, glance stage, activation cell, uptime state and as-of stamp.
last-verified: 2026-12-16
owner: platform
---

# Cockpit

The cockpit is the main screen of Undercurrent. For each registered service it shows three things: the progress of its ideas, the activation of its features and its uptime. Each is a few words or one coloured mark. The screen has no ticket count. It has no text block ([Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md)).

**Cockpit**:
The Undercurrent screen with one card for each registered service. A card has three parts: ideas in flight, features by environment, and uptime.
_Avoid_: Dashboard, monitor, ticket board

**Registered service**:
A service that has a record in `infra/services/`. It is the only unit the cockpit registers. A feature is a service-prefixed app flag of the service, and an idea joins the service through the name of its flag. A function has no record and is not a unit.
_Avoid_: Registered feature, registered function

**Snapshot**:
One redacted, schema-checked JSON document that a publisher sends to Undercurrent. It holds small states and links, never a token, a key or a private path.
_Avoid_: Export, dump

**Publisher**:
The job that reads the source of a view, removes every secret and private path, and sends a snapshot to Undercurrent with one credential. Only a publisher holds a token to a source.
_Avoid_: Sync job, scraper

**Glance stage**:
One of the five steps of an idea on the cockpit: Refine, Approved, Building, Merged, Outcome. Merged never reads as done. Only a recorded outcome does: Worked, Did not work or Unclear (the delivery terms confirmed, refuted and inconclusive).
_Avoid_: Status, phase

**Activation cell**:
The mark for one feature in one environment: blank, off, ready, active or not proven. Active means activated, with proof, in a named non-local environment. Ready means permission exists and the flag is still off. Cleared is the delivery term for ready.

Not proven means on without proof. Its reason line reads test failed or test unclear, for the delivery terms refuted and inconclusive.
_Avoid_: Enabled, released

**Uptime state**:
The state of one service in one environment: up, down, unknown or not measured. The chip shows the state now. History shows only in a 14-day strip. Unknown means the newest record is too old. Not measured means no prober runs there.
_Avoid_: Health, degraded

**As-of stamp**:
The time at which a publisher built one field. Each view shows its own stamp. A field older than twice its promised age loses its colour and reads stale.
_Avoid_: Last updated

**Verdict**:
The one word above all cards: All well, Needs you, Needs attention or No data. A fresh bad state wins over missing data. It is No data only when nothing fresh is wrong and a source is stale or missing. Needs you shows only for a money ask.
_Avoid_: Health score, status
