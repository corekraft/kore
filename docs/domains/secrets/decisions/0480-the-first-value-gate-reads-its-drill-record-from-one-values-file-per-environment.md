---
status: proposed
summary: The first-value gate of the secrets API reads its drill record from one values file per environment, which the pod reads only from its own release, and reads the seal key id from the seal config that the CLI passes in at render.
date: 2026-12-30
last-verified: 2026-12-30
---

# ADR 0480: The first-value gate reads its drill record from one values file per environment

Refines: [Restore drills prove each backup](../../../principles/safety/restore-drills-prove-each-backup.md). A fact of the first application value counts only when a drill has proved it.

Ticket: [The first-value gate of the secrets API reads its facts per environment](https://github.com/corekraft/kore/issues/9464).

## Context

The first-value gate of the secrets API refuses the first application value of an environment until four facts hold. Three facts come from two drill files: two from the drill record, and one from the off-box copies file. One fact comes from the listener, read at each write.

Until now the drill record reader and the current key id port are stubs. Every drill fact is missing, so the gate refuses every first value.

The owner asked for a real reader. It must not read a path, an address or a commit from a request. It must not read GitHub. It must not read a ConfigMap through the Kubernetes API.

## Decision

**The drill record is one values file per environment.** The file is `infra/environments/<environment>/values/secrets-api-restore-drill.yaml`, in JSON form like its neighbours. It holds one object, `restoreDrill`, with the newest record only. The object has these fields:

- `schemaVersion`
- `environment`
- `drill`
- `date`, in UTC
- `snapshotId`
- `sealKeyId`
- `valueSha256`
- `run`, a link to the drill run
- `snapshotJob`, optional: the name of the Job of the daily CronJob that made the snapshot. A snapshot made by hand leaves it out.

The object gives the fact `restoreDrillPassed`. It gives `snapshotJobRan` only when it also names `snapshotJob`. It gives no `offBoxCopiesConfirmed`: that fact comes from the off-box copies file, which is not built yet, so the fact stays missing. Until the snapshot manifest can name the Job, `snapshotJobRan` stays missing too, and the drill does not guess the name.

**Only the drill command writes the drill record,** `secrets-api-restore-drill.yaml`. **Only the command that the owner runs writes the off-box copies file,** `secrets-api-off-box-copies.yaml`. Both files sit in the same environment folder, and a reviewed pull request brings each one. No other writer may write either file. The gate reads what the release carries and nothing else.

**The chart carries the file into the pod.** The secrets API workload chart reads the file as a layer. Its schema refuses unknown, missing and wrong fields. It renders the file into its own ConfigMap, which the pod mounts read only. The pod reads only the file that its own release rendered.

**The gate refuses a record that is:**

- missing, empty or unreadable;
- for another environment than the pod's own;
- older than 30 days;
- dated in the future.

A double record refuses the file. A double record is a file that holds two `restoreDrill` objects for one environment, and the gate then counts every fact of that file as missing. The three records of a drill log are a different thing, and the gate does not read them. The common values hold no default for the file, so no environment inherits a record.

**The seal key id comes from the seal config.** The one source is `current_key_id` in the static seal block of the OpenBao values layer of that environment. The kore CLI already reads that value. The CLI passes it into the chart when it renders. A spec fails when the rendered value and the config differ. No value means the gate refuses.

**The key id is a limit of the release, not a live answer.** It names the seal key of the release. It does not show the store's current state.

**The live check is layer 3.** The API computes the SHA-256 of the drill value and reads the expected hash from its own store at each check. Layer 3 is never optional and never cached. Layer 3 is built behind a stub. The store port is still missing, so the stub answers missing and the gate refuses.

**The secrets API flag stays off in every environment.** This record turns no flag on.

## Consequences

- A release without the file refuses every first value. This is the safe default.
- The drill command must write the file and bring it through a reviewed pull request before any fact can hold.
- The chart schema and the CLI render are part of the same change, so a wrong or missing field fails the render, not the gate.
- Layer 3 is built behind a stub, so no live check holds yet. Until the store port lands, a fact that holds in the file is a release fact, not a live fact.

## Parts and their state

The ticket lands in three changes, in this order. A part that is not built answers missing, so the gate refuses.

- **Change 1, built.** The gate refuses a first value when the record read fails, when the key id read fails, when the key id is empty, when a record names no drill, and when a snapshot time lies after the record date. The TLS fact counts a failed listener read as missing.
- **Change 2a, built.** The record port reads `restoreDrill` from the fixed path that the release mounts, and reads nothing from a request. A double record is a file that holds two `restoreDrill` objects, and the port refuses it. The port gives `restoreDrillPassed`, and `snapshotJobRan` when the object names `snapshotJob`. Until change 2b mounts the file, the port reads nothing and the gate refuses.
- **Change 2b, built.** The chart schema, which refuses unknown, missing and wrong fields. The ConfigMap, its read-only mount, and the checksum on the pod template. The chart renders an empty file when no release names a drill, so the gate refuses.
- **Change 3, built.** The key id port reads the chart value `sealKeyId`, which the chart renders into the server's environment. A value that is not set counts as missing, so the gate refuses. The chart has no default for it. The live proof sets no `sealKeyId` yet, so its gate refuses every drill fact, as before. The render spec checks, for each environment that lists OpenBao values, that the rendered value equals the key id which that environment's winning config names, read by `sealKeyIdOfEnvironment`. An environment whose winning config has no static seal block gives an error, and never the common value. The change that layers the drill file gives the scratch store its own static seal with a made-up id, and the proof reads that one.
- **Install rule.** Only the live proof renders this chart today. The change that installs the secrets API in an environment must pass both `sealKeyId` and the restore drill values file the same way, from the seal config and the environment's own values file. Until it does, the gate refuses there.
- **Not built, later.** The off-box copies file and its reader, which give `offBoxCopiesConfirmed`. Until then that fact is missing.
- **Built behind a stub.** Layer 3, the SHA-256 check of the drill value. The API reads the expected hash from its store at each write, and never caches it. The store port is still missing, so the stub answers missing and the gate refuses. The store port belongs to [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369). No flag turns on before it lands.

## Proof

Each refusal above has a spec that drives the gate through its interface. A render spec fails when the rendered key id differs from the seal config. Layer 3 has unit and API specs for each case: missing, a matching hash, a mismatched hash, and an empty or unreadable answer. Its live proof waits for the open issues, and this record claims no live proof.
