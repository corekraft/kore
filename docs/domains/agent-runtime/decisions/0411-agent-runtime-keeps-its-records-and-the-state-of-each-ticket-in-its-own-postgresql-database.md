---
status: accepted
summary: "agent-runtime moves its sandbox records, its history and the state of each ticket from files to its own PostgreSQL database before a second instance or a second lane; memory, transcripts, credentials and changed files stay out of it."
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0411: agent-runtime keeps its records and the state of each ticket in its own PostgreSQL database

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md#the-store-of-the-records)
- [agent-runtime runs on kore-nonprod as a platform component with one replica, for a limited time](0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md)

## Context

agent-runtime keeps one JSON file for each agent sandbox and one history file.
They are on one volume. The first record chose files because a database is one
more thing to run. It also names the limit: only one instance can use the
directory.

That limit has these effects:

- The service runs one replica, and each update stops its API.
- The volume needs its own backup and its own restore drill. The platform has a
  backup path for PostgreSQL databases, and none for this volume.

The exception for one replica ends before a second lane moves to an agent
sandbox, and before prod.

An agent sandbox can stop at any time. Its memory must not go to a snapshot,
because it can hold a sign-in. So a new agent sandbox can continue a ticket only
from facts that are outside the old one.

The owner accepted this record on 2026-12-24.

## Decision

1. **One database of its own.** agent-runtime gets its own PostgreSQL database
   through the
   [PostgreSQL platform API](../../data-services/decisions/0008-crossplane-postgresql-platform-api.md).
   It does not use the database of Agent Substrate. That database has no backup,
   and its rebuild deletes it.
2. **What it holds.**
   - the record of each agent sandbox
   - the history: the notices, the ended marked agent sandboxes, the open ends
     and the keys of ended starts
   - the state of each ticket: its number, its agent sandbox, its state, its
     times, its base commit and its last holding commit.
3. **What it never holds.** No credential, no memory of an agent sandbox, no
   transcript, no terminal text and no file content. Transcripts go to
   SeaweedFS. Changed files go only to the holding repository, after each check
   of
   [agent-runtime does all of GitHub for a marked agent sandbox, and a result reaches kore only after a reader accepts it](0360-agent-runtime-does-all-of-github-for-a-marked-agent-sandbox-and-a-result-reaches-kore-only-after-a-reader-accepts-it.md).
   The database keeps the commit id.
4. **Only the service connects.** No agent sandbox gets an address, a network
   path or a password for the database.
5. **A new agent sandbox can continue a ticket.** It starts from the base commit
   and the last holding commit. Work after that commit is lost. The service
   starts no new agent sandbox by itself: a person decides, as now.
6. **A write comes before its effect.** The service commits the record of a start
   before it makes the actor. It commits an end before the delete. When the
   database does not answer, the service starts no agent sandbox and takes no
   ticket.
7. **The same stack as the other Kotlin services.** HikariCP is the pool and JDBI
   runs the SQL, as
   [Grants uses HikariCP as its pool and JDBI for its SQL](../../identity/decisions/0322-grants-uses-hikaricp-as-its-pool-and-jdbi-for-its-sql.md)
   says for the Kotlin services.

### When

The files stay for the first agent sandbox on kore-nonprod. This change does not
delay the first sign-in. The database is in use before the first of these:

- a second instance of the service
- a second lane in an agent sandbox
- prod.

### The move

- A flag selects the store, and the service reads it one time at its start. It is
  off in each environment.
- Switch the flag only when no agent sandbox is in operation and no notice or end
  is open. Then no live record needs a copy.
- The service imports the history file before the switch, because it holds the
  keys that stop a late repeat of a start.
- The volume stays until a restore drill of the database passes.

## Alternatives

- **Keep the files.** The service stays at one replica, and the volume needs a
  backup of its own.
- **Use the database of Agent Substrate.** Its rebuild deletes the records that
  the rebuild must read.
- **Keep snapshots or changed files in PostgreSQL.** One snapshot had 512 MiB in
  a trial, which makes the database and each backup large. Unchecked files can
  hold a credential, and a backup then keeps it.
- **Give each agent sandbox its own database access.** This puts a credential in
  the agent sandbox.

## Consequences

- The database is one more thing that the service needs. While it does not
  answer, no agent sandbox starts and no ticket is taken.
- A sweep that cannot read the records ends no agent sandbox. So the time limits
  of a sign-in depend on the database. An alarm must show a sweep that did not
  run.
- Two instances also need one owner for each sweep, start and end, and a shared
  count against the limits of the node. The database makes this possible. It does
  not do it, so the one-replica exception stays until a test with two instances
  passes.
- After a restore, a record can be up to 24 hours old. The service compares the
  records with the actors of Substrate before it starts an agent sandbox. The
  ticket for that check is
  [feat(agent-runtime): a check finds an agent sandbox that has no record](https://github.com/corekraft/kore/issues/8918).
- The backup exception for the volume ends at the latest on 2027-01-31. If the
  database is not in use by then, the volume needs its own backup, as
  [feat(agent-runtime): a backup with a restore drill covers the records of the agent sandboxes](https://github.com/corekraft/kore/issues/8917)
  says.
- This record adds no install, no database and no spending. Each comes in its own
  change.

## Proof

- A test stops the service between the commit and the effect of each start and
  each end. The next start of the service finishes or removes it.
- Two instances get the same start at the same time, and one actor exists.
- A second agent sandbox continues a ticket from the last holding commit after
  the first one is deleted.
- A search of a database dump finds no made-up credential that a test put in an
  agent sandbox.
- A restore drill of the database passes.
