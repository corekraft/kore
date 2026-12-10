---
status: accepted
summary: The agents VM and the judge VM of kore-vps are created from the floating alias images:debian/13/cloud, an exception to Pin everything, because the image server keeps a build for only a few days.
date: 2026-12-10
last-verified: 2026-12-10
---

# ADR 0251: The VM roles of kore-vps take the floating Debian 13 cloud image

Source: [the ticket for the role judge](https://github.com/corekraft/kore/issues/4328) and [the pull request that adds the role](https://github.com/corekraft/kore/pull/4491).

## Context

- [AGENTS.md](../../../../AGENTS.md) says "Pin everything": images use exact versions.
- The agents VM role and the judge VM role launch `images:debian/13/cloud`.
- On 2026-12-10, the image server listed only three daily builds of this image. A pinned fingerprint would stop working after about 3 days.
- The host is [rebuilt from git](../../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md). A rebuild must be able to create both VMs.

## Decision

The two roles keep the alias `images:debian/13/cloud`. This is an exception to "Pin everything" for these two VM images only. The release (Debian 13) and the variant (cloud) stay fixed. The build does not.

A role reads the image only when its VM does not exist. A later apply does not change a VM that exists.

To find the build of a VM, read `incus config get <vm> volatile.base_image` on the host.

## Consequences

- Two VMs that are created on different days can run different builds.
- The creation of a VM trusts the current build of the image server.
- Open this decision again when the host has a store that keeps a chosen image through a rebuild, or when a difference between builds causes a fault.
