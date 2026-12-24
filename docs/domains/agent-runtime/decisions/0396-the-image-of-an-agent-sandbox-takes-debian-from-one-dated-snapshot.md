---
status: accepted
summary: The image of an agent sandbox takes its Debian packages from one dated snapshot over HTTPS and names no package version; apt checks each signature, and not the validity date of the three snapshot sources.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0396: The image of an agent sandbox takes Debian from one dated snapshot

Source: [a person signs in to Claude Code from the terminal of an agent sandbox](https://github.com/corekraft/kore/issues/8474)

## Context

The build of the image of an agent sandbox installs Debian packages. Before, the build named one version of each package and read the live mirror. The mirror removes an old version when a new one comes. Then a build of the same commit fails. The packages that those packages need had no pin.

[Pin everything](../../../principles/platform/pin-everything.md) is the rule. owner-main chose one dated snapshot on 2026-12-23.

## Decision

1. The build reads Debian only from `snapshot.debian.org`, at one time stamp, over HTTPS. `DEBIAN_SNAPSHOT` in `apps/agent-runtime/image/Dockerfile` names the time stamp.
2. The build names no version of a package. The time stamp pins each package and each package that it needs.
3. apt checks each signature with the keyring of Debian.
4. apt does not check the validity date of the three snapshot sources. This is the one exception. The index of a fixed date expires, and then a build with the check on fails. The option is on each of the three sources, and not on apt as a whole.
5. The CA roots for HTTPS come from the `ca-certificates` package of the same time stamp. The builder gets the package and checks its sha256.
6. The build stops when one index does not load.
7. The snapshot sources exist only in the build step. The finished image keeps the sources of its base.
8. Kore raises the time stamp at least each 30 days. Kore also raises the time stamp at once for a serious fault in a package of the image. An agent or a person can raise it. [Raise the snapshot date of the sandbox image at least each 30 days, first on 2027-01-22](https://github.com/corekraft/kore/issues/8879) holds that work.

## Consequences

- Each build of one commit gets the same packages.
- The image gets no security fix of Debian until an agent or a person raises the time stamp.
- apt can accept an older index that Debian signed. HTTPS to one fixed host limits this risk.
- A build fails while `snapshot.debian.org` does not answer. Then a person runs the build again.
