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

The S3 identities come from `/etc/kore/seaweedfs/<name>.json` on the host, where
`<name>` is the vps overlay's `backup.target.credentials.secret`. The role
requires that file to be mode 0400, owned by root, and refuses one that holds a
read or list identity. It pushes the file to `/etc/seaweedfs/identities.json`
in the container and never templates its value. It cannot detect a prune
identity, since SeaweedFS treats deletion as a write; the owner keeps that off
the box. The file is the exception recorded in the ADR titled
[Application secrets never enter git, not even encrypted; they enter the platform only through the secrets API of the Secrets product; the store keeps them encrypted at rest](../../../../../docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md).

The role runs only while the `database-backups` flag is on. That flag is off in
every overlay, so the role changes nothing on the host yet. The unit is
installed but not started: the service gets its credentials and TLS in a later
change, so no S3 listener runs before then.
