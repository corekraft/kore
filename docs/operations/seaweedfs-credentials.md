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

The host helper makes the SeaweedFS write identity. It writes the identity to a
root-only file and prints it once on stdout. The `kore backup write-credential`
command reads that JSON from stdin and applies the backup Secret. One pipe runs
both.

Before you run the pipe:

- The command refuses while `database-backups` is off. This runbook does not
  turn that flag on.
- Create the directory `/etc/kore/seaweedfs` with mode 0700. The helper refuses
  to run without it.

Run this one line as the owner. Replace the helper path with the path where you
installed the helper:

```sh
sudo <path to seaweedfs-write-identity.sh> /etc/kore/seaweedfs/write-identity.json | kore backup write-credential --environment vps
```

Never run the helper without the pipe. Without the pipe, it prints the write
identity on the screen.

If the pipe fails:

- If the helper failed, it left no file. Run the pipe again.
- If the command failed and the file exists, do not run the helper again. The
  helper refuses an existing file. Run this line instead:

```sh
sudo cat /etc/kore/seaweedfs/write-identity.json | kore backup write-credential --environment vps
```

- The command refuses empty stdin and applies nothing. A helper failure
  therefore never applies a partial Secret.

The helper is the script
[seaweedfs-write-identity.sh](../../infra/hosts/vps/roles/seaweedfs/files/seaweedfs-write-identity.sh).
Do not copy the value into another file, a log or a chat.

## Copy the write key into the Secret

The pipe above applies the Secret. Do not copy the value by hand.

1. Read the status line that the command prints. It says `created` or `updated`.
   It prints no value.
2. The Secret is the one named in the Names section above.
3. The first change after the key is live on vps moves it into the secrets API.
   The decision [Application secrets never enter git, not even encrypted](../domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md)
   sets that rule.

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

- The main branch has the host helper and the write command. The pipe runs only
  once `database-backups` is on.
- Live proof on the vps cluster is outside the worktree. The owner turns the
  backup flags on only after the drill is ready.
