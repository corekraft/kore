---
status: active
summary: Undercurrent is the platform service that keeps the records of every subject Kore runs, the services, agents, lanes, features, ideas, plans, databases, backups and drills, and shows the owner at a glance what works, what does not work, how far the work is and what it spends.
last-verified: 2026-12-18
owns:
  [
    "docs/domains/undercurrent/**",
    "docs/domains/cockpit.md",
    "apps/undercurrent/**",
    "tools/kore/src/config/kore-uptime-publisher-image.spec.ts",
  ]
---

# Undercurrent

Undercurrent is how the owner makes sense of the software factory that Kore
hosts. Each thing that Kore runs registers in it without a separate step: an
application, an agent, a database, a backup, a drill. Its owner pushes the
registration, and Undercurrent keeps the state changes as append-only records.
One look shows what works, what does not work, how far the work is and what it
spends. A person and an agent read the same API.

It is a platform service, like the identity service and the flagger. The
decision is [Undercurrent is a platform service that keeps the records of every subject Kore runs](../../decisions/0306-undercurrent-is-a-platform-service-that-keeps-the-records-of-every-subject-kore-runs.md). It widens
[Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md), which stays the decision for the cockpit screen.
The plan is [Undercurrent Cockpit Plan](../../../infra/plans/24-undercurrent-cockpit.md).

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md), the [Cockpit](../cockpit.md) terms and
[capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **The cockpit.** A verdict word, a look-first list, a factory band and one
  card for each registered service, with its plan, activation and uptime.
- **The factory band and the agent statistics.** Services, agents, features in
  flight, backups and drills, Main and spend, each one click from its detail.
  For each lane: activity, quality and spend.
- **One registration API.** The owner of a subject pushes its registration and
  its state. A subject that misses its promised report shows grey.
- **One read API.** The screen and every agent read the same answers, with
  sign-in.
- **History as records.** A state change is an append-only record with a stable
  subject key ([A cockpit subject has one opaque key that the BFF mints once, and its records are append-only](../../decisions/0282-a-cockpit-subject-has-one-opaque-key-that-the-bff-mints-once-and-its-records-are-append-only.md)).

## What it does not offer

- **An action.** Undercurrent observes and links. Re-sync, restart and retry
  stay with the owner of the resource. Filing a ticket from a fault stays.
- **Discovery.** Undercurrent never scans a cluster, git or a host.
- **Raw telemetry.** Metrics, traces and logs stay in the telemetry stack.
  Undercurrent derives states from them and links to them.
- **A spend limit.** It shows spend after the fact and its projection. The line
  that raises Needs you is the owner's money decision.

## Next to other domains

- **Kore API** registers a service when a repository registers with Kore. Until
  then the service record in `infra/services/` stands in, behind one reader.
- **Factory** registers each agent at spawn and each lane. The agents report
  through OpenTelemetry.
- **Telemetry** carries the OpenTelemetry signals and the Grafana views that
  each state change links to.
- **Data protection** reports each backup and each drill, and owns the backup of
  the Undercurrent database.
- **App flags** and **Evidence and activation** supply the activation cells.
- **Signals and alerts** owns the alert email that the outside prober sends.
- **Identity** declares the sign-in clients for people and agents.
- **Images** builds, signs and attests the Undercurrent images from the Kore
  repository.
- **App release** owns the release path of the app.
- **Platform releases** owns the catalog entry that `platform up` installs, and
  the flag line that turns it on.
- **Portal** supplies the deploy state of each service, read from Argo CD.
- **Secrets** holds the ingest credential. It enters the platform only through
  the secrets API.

## Invariants

- **The owner of a subject pushes it.** Undercurrent never scans
  ([Platform principles](../../principles/platform/README.md), One owner per
  resource).
- **Grey, never green, without a fresh report.** A missing or stale report
  never reads as well.
- **A fresh bad state wins over missing data.**
- **Nothing is overwritten.** A change is a new record.
- **Fail closed.** Every read needs sign-in.
- **No token, key or private path** reaches a snapshot, a record or the
  browser.
