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

The role runs only while the `database-backups` flag is on. That flag is off in
every overlay, so the role changes nothing on the host yet. The unit is
installed but not started: the service gets its credentials and TLS in a later
change, so no S3 listener runs before then.
