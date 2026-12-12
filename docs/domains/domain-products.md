# Domain products

The [context map](context-map.md) links to this file.

The 16 domains the owner settled. Each has one lane. Capabilities in short come
from the map; each charter states them in full.

| Slug                | Capabilities, in short                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| images              | Signed, attested candidates; admission by signer at a SHA; vps registry refilled by digest                         |
| app-release         | Candidate to bump PR with no human; checklist merge; automatic revert; reverts before bumps                        |
| app-flags           | Per-app flag state mounted into the pod                                                                            |
| golden-path         | BFF and static frontend read flags; a signed-in BFF scales                                                         |
| database-change     | Shadow-rehearsed migrations; recorded break-glass; contract only after soak and a fresh backup                     |
| suborgs             | Services per suborg; no data loss on delete; sandbox teardown; declared egress                                     |
| secrets             | OpenBao per suborg; scoped, rotated secrets; values off argv and disk; token rotation reaches its users            |
| host-node           | Eviction before OOM; windowed k3s upgrades; rehearsal k3s; one port table; host backup target; the window          |
| platform-releases   | Measured memory sizing; one rollback owner per release                                                             |
| evidence-activation | Clearances with provenance, what a verification outcome proves, activation windows, flag governance and retirement |
| data-protection     | Daily backup, restore, scratch clone, OpenBao snapshot, ledger copy, restorable proof                              |
| name-serving        | Gateways and listeners per suborg; served from the record; hostname ownership                                      |
| names-certificates  | Internal zone on the tailnet; ACME DNS-01 and HTTP-01; public records; registration expiry                         |
| signals-alerts      | Disk and volume alerts; the single notify-only alert path and its contract                                         |
| factory             | Spawn with guards; fixed advisor handoff; merge on the principles verdict; writer token limit                      |
| mesh-security       | Ambient enrollment; inbound capture and its bypass trade-offs                                                      |
