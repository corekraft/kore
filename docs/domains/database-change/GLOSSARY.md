---
status: active
summary: The terms Database change safety uses in its own sense, from expand and contract migrations to the shadow run, break-glass and the two database credentials; shared terms link to the context map.
last-verified: 2026-11-29
---

# Database change safety glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the delivery loop terms (safety pattern, two-way door), the flag
terms (feature flag, flag manifest, proof run) and the app model terms
(service, app record). Data protection and recovery defines **Restorable
backup** ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision),
What restorable means; #1652), which the contract release gate reads and never
restates. A word with another meaning
elsewhere is listed as a pair under
[Terms with two meanings](../terms-with-two-meanings.md): here
_contract_ means a schema change that removes data, and _soak window_ the time
before a contract release.

**Migration**:
One file in an app's `migrations/` directory, applied once, in order, and
recorded in `schema_migrations`. Migration files are append-only: a release
adds files and never edits or removes one.
_Avoid_: Schema script, changeset

**Migration hook**:
The Sync-phase hook Job that runs a release's migrations from the release's own image,
with the **Migration credential**, before its new pods roll. A failure fails
the sync and the old pods keep serving.
_Avoid_: Init container, startup migration

**Expand migration**:
A schema change that the previous release still runs correctly against. A
normal release carries only these.
_Avoid_: Additive migration

**Contract migration**:
A schema change that removes what an earlier release stopped using. It ships
alone, in a later release, after the soak. Not a contract step of a
capability's chain.
_Avoid_: Cleanup migration, destructive migration

**Expand allowlist**:
The fixed list of statements the eval accepts as an **Expand migration**:
CREATE TABLE, ADD COLUMN nullable or with a default, a non-unique CREATE INDEX
CONCURRENTLY and ADD CONSTRAINT NOT VALID. Any other statement, and any
statement or file the eval cannot read, is a contract.
_Avoid_: Safe list, whitelist

**Migration plan**:
The attestation that records each of a release's migrations as expand or
contract and the release's kind (none, expand, data contract or code
contract). Only the image that carries the migrations reads them; every other
image attests an empty plan.
_Avoid_: Migration report, schema diff

**N-1 check**:
The eval step that applies a release's new migrations to a scratch database and
runs the previous release's test suite against it, so a failed rollout leaves
the old pods on a schema they still work with.
_Avoid_: Backward-compatibility test, compat check

**Contract release**:
A release that carries only a contract step and names the **Last-used
release**: a data contract (contract migrations only, touching nothing but the
migrations and tests) or a code contract (a flag and its off path deleted, no
migration). It states its **Soak window**.
_Avoid_: Cleanup release

**Last-used release**:
The release a **Contract release** names as the last one that used what it
removes. The contract is allowed only once that release has run for the soak
window with no revert since.
_Avoid_: Previous release, base release

**Soak window**:
The time the **Last-used release** must have run, with its replacement flags on
and no revert, before a **Contract release** may follow. Set per rollout, as
short as hours, 24 hours when the record writes none. Not an app flag's soak
window or a flag soak.
_Avoid_: Bake time, cooldown

**Shadow migration**:
A run of a release's migrations, schema or data, on a copy of the database
before the real migration runs, followed by the previous and new release's
suites. The real migration runs only when the shadow run passed.
_Avoid_: Dry run, rehearsal

**Break-glass**:
The emergency primitive that lets a release skip the **Shadow migration**. Every
use is recorded with who, when, which release and why, and shown to the owner;
it bypasses nothing else.
_Avoid_: Override, force

**Migration credential**:
The DDL role a database's **Migration hook** connects as, generated in the
cluster and rotated on a period. No running workload mounts it.
_Avoid_: Admin credential, owner password

**Runtime credential**:
The DML-only role a running app connects as. It can read and write rows and
cannot change the schema.
_Avoid_: App password, database user
