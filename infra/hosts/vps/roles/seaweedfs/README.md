# SeaweedFS interim backup target

This role runs a pinned SeaweedFS, version 4.58, in its own Incus container
named `seaweedfs`. The container sits outside k3s, on its own thin volume of the
Incus pool, so a deleted claim or a full k3s volume cannot take the backups.

The target shares the host's disks. It sits on the same RAID1 pair as the host,
the k3s volume and the agents VM. It is not off-host, so it does not survive the
loss of the box. The vps overlay labels it `interim`
([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../../../../../docs/domains/data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)).

The release archive is fetched on the host and checked against its pinned
sha256 before the container uses it.

The S3 identities come from one root-only file on the host, never from git.
The file is `/etc/kore/seaweedfs/<name>.json`, where `<name>` is the vps
overlay's `backup.target.credentials.secret`. Before the role creates anything,
it requires the file to exist and to be mode 0400, owned by root and group
root. It pushes the file into the container at `/etc/seaweedfs/identities.json`
with `incus file push`, and only when the checksums differ. The unit loads it
with `-s3.config`. The role never templates the file's value, and every task
that reads or moves it runs under `no_log`.

Before it pushes, the role searches the file for a read or list identity and
refuses a file that holds one. It cannot detect a prune identity: SeaweedFS
treats deletion as a write, so a prune identity carries the same actions as the
write identity. The owner keeps any prune identity off the box.

The file is a recorded exception to the rule that no secret value sits on a node
disk, in the ADR titled
[Application secrets never enter git, not even encrypted; they enter the platform only through the secrets API of the Secrets product; the store keeps them encrypted at rest](../../../../../docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md).

The role runs only while the `database-backups` flag is on. That flag is off in
every overlay, so the role changes nothing on the host yet. The unit is
installed but not started: the service gets its credentials and TLS in a later
change, so no S3 listener runs before then.
