---
status: active
summary: The terms of the Undercurrent cockpit, the glanceable view of each registered service: its snapshot, publisher, glance stage, activation cell, uptime state and as-of stamp.
last-verified: 2026-12-18
owner: platform
---

# Cockpit

The cockpit is the main screen of Undercurrent. For each registered service it shows three things: the progress of its ideas, the activation of its features and its uptime. Each is a few words or one coloured mark. The screen has no ticket count. It has no text block ([Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md)).

**Cockpit**:
The Undercurrent screen with one card for each product. A card shows the domains the product composes, its ideas in flight, its features by environment and the uptime of its services.
_Avoid_: Dashboard, monitor, ticket board

**Registered service**:
The [subject](undercurrent/GLOSSARY.md) of kind service: a service that Kore hosts for a repository that registered with Kore. It belongs to one domain and shows on the card of each product that composes that domain. It joins Undercurrent when the repository registers, without a separate step. An idea joins the service through the name of its flag.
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

**Service state**:
The state of one service on the services list: up, not up, switched off or not known. Up means every fresh reading is up. Not up means a fresh reading is down or the application does not answer. Switched off means a platform service is off by its flag, and it never reads as not up. Not known means no reading can be read, or a reading is missing or stale, and it never reads as up. A platform service adds no missing item for ideas, plan or product.
_Avoid_: Health, service status

**As-of stamp**:
The time at which a publisher built one field. Each view shows its own stamp. A field older than twice its promised age loses its colour and reads stale.
_Avoid_: Last updated

**Verdict**:
The one word above all cards: All well, Needs you, Needs attention or No data. A fresh bad state wins over missing data. It is No data only when nothing fresh is wrong and a source is stale or missing. Needs you shows only for a money ask.
_Avoid_: Health score, status

**Plan view**:
The first part of a card. It shows the plan of the service as a purpose line and the steps in order. Each step has one state word: Done, Now, Blocked, Next or Later. It shows no ticket count.
_Avoid_: Roadmap, progress bar

**Subject key**:
The opaque key of a [subject](undercurrent/GLOSSARY.md). The BFF mints it once, at first sight. It stays when a title, an order or a flag changes.
_Avoid_: Id, slug

**Alias**:
Another handle of a subject: an idea file number, a plan file name, a flag name, a ticket number or a title. An observation joins a subject when any alias matches.
_Avoid_: Name

**Record**:
One append-only line in the database of Undercurrent. It has a subject key, a kind, a versioned body, a time, a source link and the version it speaks of. A correction is a new record that names the record it replaces.
_Avoid_: Row, entry, log line

**Latest view**:
The current state of each subject, read from the records. It is a view and not a stored overwrite.
_Avoid_: Current table, snapshot store

**Change mark**:
A short mark on a subject that shows that its record changed in the last seven days. One click shows the change record: what changed, when, the source text and a link.
_Avoid_: Change log, audit trail

**Proof record**:
A record that proves that an idea changed, a step finished, a flag became active or an app stayed up. It is proof only while it is append-only, and it shows unbacked until a tested restore holds.
_Avoid_: Evidence row

**Unbacked**:
The state of a proof record when the database has no fresh backup with a tested restore. The one-click detail says so.
_Avoid_: Unprotected
