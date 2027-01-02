---
status: accepted
scope: platform
summary: The proof run of Lanes in Docker Compose may build its image on a workstation. The image is never pushed and never changes the release lock. This is the one exception to the rule that a build on a workstation runs only in its local cluster.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0519: The Docker Compose proof run is a recorded exception to the workstation build rule

Source: [`infra/plans/29-wayfinder.md` § 5. The streams](../../infra/plans/29-wayfinder.md#5-the-streams), the Proof stream

Refines: [Deploy often from one trusted release](../principles/platform/deploy-often-from-one-trusted-release.md)

## Context

The plan to build Wayfinder runs each proof of Lanes in Docker Compose. A
proof run starts the image of one commit with its database, as
[Start Lanes in Docker Compose at one commit](https://github.com/corekraft/kore/issues/10047)
says. The principle allows a build on a workstation only in its local cluster.
Docker Compose is not a local cluster, so the rule as written forbids the run.

The plan makes Docker Compose the default for proof runs. The Lanes image and
its database are real. GitHub, Identity and agent-runtime are mocks, and each
proof names each mock. Eight proofs run at once, each with its own project
name, network and ports. The local cluster is used only for a slice that
changes a part that Docker Compose mocks, because heavy runs on the runner
wait for shared locks.

## Decision

- `kore lanes-proof` may build an image on a workstation and run it in Docker
  Compose. This is the one exception to the rule that a build on a workstation
  runs only in its local cluster.
- The image is never pushed.
- The image never changes the release lock. Only protected release automation
  writes the release lock.
- The exception covers `kore lanes-proof` and no other build on a workstation.

## Consequences

- A proof run shows how one commit behaves. It is not a release and cannot be
  promoted to another environment.
- A change that lets the image leave the workstation, or that writes the
  release lock from it, breaks this record. Such a change needs a new record
  first.
