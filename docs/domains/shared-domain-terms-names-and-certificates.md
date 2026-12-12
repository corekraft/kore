# From Names and certificates

The [context map](context-map.md) links to this file.

**Platform domain**:
The one bought domain the platform serves apps under, held as a single zone at
the DNS provider. Every suborg's default names derive from it. The vps overlay
holds the bought domain, `corekraft.ca`; the other environments hold only the
placeholder domain, and a run-time value can override the vps overlay.
_Avoid_: Root domain, base domain

**Run-time value**:
A setting supplied by the environment of the machine that runs Kore and never
committed, for a fact that is public but kept out of the repository, such as
the platform domain or the host's public address. It is not a secret, so it is
not encrypted.
_Avoid_: Local config, env override

**Foreign name**:
A claimed hostname under a domain the platform does not own. It is served only
on the External Gateway, and only after a certificate authority has proved that
its public DNS points at the platform.
_Avoid_: External domain, custom domain
