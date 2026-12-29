---
status: accepted
summary: The service agent-runtime gets its actor template and the address of the Kubernetes API from kore platform up, which also makes its namespace, and it restarts on a new template.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0410: kore platform up gives agent-runtime what it needs from the cluster

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers).
The ticket is
[feat(agent-runtime): the service pod gets its access to Agent Substrate with the smallest rights, off](https://github.com/corekraft/kore/issues/8562).

This record refines [agent-runtime adopts Agent Substrate for its agent sandboxes](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
It also refines [agent-runtime gives its agent sandboxes one worker and one actor template that git renders](0377-agent-runtime-gives-its-agent-sandboxes-one-worker-and-one-actor-template-that-git-renders.md).

## Context

The Substrate setup renders the actor template in its own namespace. The service
runs in another namespace and needs that template and the Kubernetes API.
The address of that API is a fact of each cluster, and git does not hold it.

## Decision

- The Substrate setup chart writes a copy of the actor template into the
  namespace of the service. `kore platform up` makes that namespace first.
- The pod of the service carries a checksum of the template, so a new template
  restarts the service.
- The chart of the service looks up the address of the Kubernetes API at
  install. It opens the egress of the service to that address only.
- The release fingerprint holds a hash of that address. So a new address
  upgrades the release at the next `kore platform up`.
- In Substrate the service has rights only in its own atespace. In the cluster
  it reads only the public trust bundles.

## Reason

A value in git for the address goes stale with each new cluster. A setting by
hand for the template goes stale with each new image. A render with no cluster
cannot install the service, so install it with `kore platform up`.
