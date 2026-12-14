# Contract: the backup copy

Status: proposed, the first slice of [#3200](https://github.com/corekraft/kore/issues/3200), built against the advisor's decision on [#3286](https://github.com/corekraft/kore/issues/3286) (2026-12-06). It changes no overlay and no render: `database-backups` stays false in every overlay, and the stub in `tools/kore/src/security/secrets-backup-copy.ts` returns nothing while it is off.

The provider is Secrets: the store and the copy of each backup role's password. The requester is Data protection and recovery: the backup job in `kore-backup` reads the copy. The source Secret is written by the PostgreSQL composition, which Data services owns (#2715). Secrets does not build that composition; this page is its stand-in.

Read it with [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md), which says the password is "copied into one backup-job namespace per environment through a store that reads only the `<database>-backup` Secrets".

## The source

- One Secret per backed-up database, `<database>-backup`, in the database claim's namespace, with the key `password`. Main has no such Secret yet; #2715 is to generate it beside the DDL and DML passwords.
- The copy reads that key and no other. It copies no username; the backup role's name is fixed by the composition.

## The documents

With `database-backups` on, the stub renders one ServiceAccount and then, per backed-up database, four documents in this order. `<database>` is the database's name, `<claim>` its claim namespace.

1. **ServiceAccount** `kore-backup-copy` in `kore-backup`, with `automountServiceAccountToken: false`. The store authenticates as it. It is rendered once, even with no database.
2. **Role** `<database>-backup-copy` in `<claim>`. Its one rule names `secrets`, the single Secret `<database>-backup` in `resourceNames`, and the verb `get` alone.
3. **RoleBinding** `<database>-backup-copy` in `<claim>`, binding the Role to `kore-backup-copy` in `kore-backup`.
4. **SecretStore** `<database>-backup` in `kore-backup`. Its Kubernetes provider reads `remoteNamespace` `<claim>` only, at `https://kubernetes.default.svc`, with the cluster CA from `kube-root-ca.crt` in `kore-backup`, and authenticates as `kore-backup-copy`.
5. **ExternalSecret** `<database>-backup` in `kore-backup`. It names the store above and writes the target Secret `<database>-backup` with `creationPolicy: Owner`. The target carries one key, `password`, read from the property `password` of the remote Secret `<database>-backup`.

## The read grant

- `resourceNames` names the one Secret. The verb is `get` alone. A `list` or `watch` cannot be limited by name, so neither is granted.
- The grant is a Role in the claim's namespace, never a ClusterRole and never a whole namespace.
- The store reads one claim namespace, its own. It reads no other Secret in it.

## Names

`<database>` is the default name, as [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) writes `<database>-backup`. The copy's target and the store share the name `<database>-backup`, so a database name must be unique across the list. Two databases with one name are refused, as is a claim namespace of `kore-backup`.

## Off

With `database-backups` off the stub returns no documents, whatever databases it is given, and it does not read them. A render of a chart that calls it is therefore byte-identical to main.

## Never

- A grant on a whole namespace, a ClusterRole, or any verb but `get`.
- A copy of any key but `password`.
- A value written to git, to a file or to a log. The copy is by reference: the store reads the Secret, and the stub holds no secret value.
- A live copy from the stub. It issues no credential and copies nothing; the live copy is proved after #2715, in #1671.

## What stays open

These do not block the stub. The contract holds whichever way they go.

- **The chart that renders the documents.** `platform-config` belongs to Operator portal and GitOps'. Its template is a request, not an edit here, and until it lands no render shows the store. Acceptance criterion one of #3200 waits on that request.
- **The source of the service-to-database and claim-namespace mapping.** #3200's comment of 2026-12-03 asks where it comes from. The stub takes it as its input and decides nothing about it.
- **The refresh interval and the rotation period.** The copy sets neither, so External Secrets' default applies until the owner sets one, with the rotation the composition uses.
- **The live copy.** It waits for #2715 and its proof, #1671.

## The tests

- `tools/kore/src/security/secrets-backup-copy.spec.ts`: the flag gate, the refusals, and the stub's plain data.
- `tools/kore/integration/contracts/secrets/backup-copy.spec.ts`: the stub's output against the documents above, in every overlay and with the flag on.
