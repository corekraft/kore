# SeaweedFS credentials and the drill identities

The owner steps for the interim SeaweedFS backup target on vps: the box write key,
its copy into the Secret that the backup job reads, and the read and prune
identities for a drill. This runbook holds no value. A step never puts a key, a
password or an identity into git, a log, a file that git tracks, or a command
argument.

Background: [Backups and Recovery Point Objective](backups.md#vps),
[Application secrets never enter git, not even encrypted](../domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md),
and the scope decision on [Run the interim backup target as SeaweedFS in its own Incus container](https://github.com/corekraft/kore/issues/1668#issuecomment-7817334989).

## Rules

- Git holds names only. No secret, and no new encrypted secret file, enters git.
- The backup flags named by `backupFlags` in
  [`tools/kore/src/config/backup-target.ts`](../../tools/kore/src/config/backup-target.ts)
  stay off. This runbook does not turn them on.
- No agent touches the host or the cluster. The owner runs each step below.

## Names

Each name below comes from the config domain. Read the source for the value; this
runbook does not copy it.

- **Namespace:** the value of `backupCopyNamespace` in
  [`tools/kore/src/config/chart-delivery.ts`](../../tools/kore/src/config/chart-delivery.ts).
- **Secret:** the value at `backup.target.credentials.secret` in
  [`infra/environments/vps/environment.yaml`](../../infra/environments/vps/environment.yaml).
  It is the Secret that the backup job reads by `secretKeyRef`.
- **Write identity:** the box's key. It can create objects and nothing else.
- **Read identity** and **prune identity:** held only by the owner and the
  controller. The box never holds them.

## Make the box write key

**Pending the secrets decision on [Add a host helper that makes the SeaweedFS box write identity into a root-only file](https://github.com/corekraft/kore/issues/6363) and [Render the SeaweedFS S3 identities from a root-only file outside git, and fail closed](https://github.com/corekraft/kore/issues/6362).** Do not run this step until that decision is recorded.

1. The owner runs the host helper on the SeaweedFS host. The helper creates the
   write identity only, writes it to a root-only file outside git, refuses to
   overwrite an existing file, and prints no value.
2. Keep the value in that root-only file. Do not copy it into another file, a
   log, or a chat.

The host helper is planned under the scope decision above. It is not built yet,
so this step cannot run until it merges.

## Copy the write key into the Secret

**Pending the secrets decision on [Add a host helper that makes the SeaweedFS box write identity into a root-only file](https://github.com/corekraft/kore/issues/6363) and [Render the SeaweedFS S3 identities from a root-only file outside git, and fail closed](https://github.com/corekraft/kore/issues/6362).** Do not run this step until that decision is recorded.

1. Copy the box write key by hand into the Secret named in the environment config,
   in the namespace named by the config, on the vps cluster.
2. Use kubectl stdin only. The value never goes into a command argument.
3. The key moves into the secrets API in the first change after it is live on
   vps, as [Application secrets never enter git, not even encrypted](../domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md)
   sets.

## Add the drill identities

Do this only for a restore or a drill.

1. Add the read identity and the prune identity to SeaweedFS by hand. Keep both
   off the box.
2. Run the drill. Record whether object lock works on this build, and whether a
   PUT with `If-None-Match: *` is refused on an existing key. Both findings are
   listed in [backups.md](backups.md#vps).

## Remove the drill identities

1. Remove the read identity and the prune identity from SeaweedFS as soon as the
   drill ends.
2. Check that the box write identity still creates objects, and that the removed
   identities are refused.
3. Record the removal in the drill evidence.

## Status

- The host helper, the root-only identity file, and the kubectl step are planned.
  Nothing in this runbook runs until they are built and merged.
- Live proof on the vps cluster is outside the worktree. The owner turns the
  backup flags on only after the drill is ready.
