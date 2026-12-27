---
status: accepted
summary: The owner decided on 2026-12-27 that kore-agent-runner does not join kore-nonprod as a node, the two stay separate, and agent-runtime is a service that leases capacity on kore-agent-runner.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0433: kore-agent-runner stays separate from kore-nonprod, and agent-runtime leases its agent sandboxes from it

Source: [`docs/domains/agent-runtime/CHARTER.md` § Next to other domains](../../agent-runtime/CHARTER.md#next-to-other-domains)

## Context

[kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod](0317-kore-agent-runner-becomes-the-tainted-agent-sandbox-node-of-kore-nonprod.md)
planned to join kore-agent-runner to kore-nonprod as a tainted worker node. The
join never ran, and
[refactor(host-node): remove the unused Kata agent sandbox node role](https://github.com/corekraft/kore/pull/8452)
removed the role that made it.

agent-runtime is a service with one API since
[agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](../../agent-runtime/decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
On 2026-12-27 the owner was asked if kore-agent-runner must still join
kore-nonprod. The owner answered:

> no.. kore nonprod and kore-agent-runner are separate.. agent-runtime is now a service that basically leases off kore-agent-runner.

## Decision

- kore-agent-runner does not join kore-nonprod as a node, tainted or not. The
  two stay separate machines with separate roles.
- agent-runtime is a service that leases capacity on kore-agent-runner for its
  agent sandboxes.
- The sizes of the VMs do not change. They stay as
  [the kore-epyc VMs take 24 GiB for prod, 32 GiB for nonprod and 32 vCPU for the agent runner](0372-the-kore-epyc-vms-take-24-gib-for-prod-32-gib-for-nonprod-and-32-vcpu-for-the-agent-runner.md)
  sets them.
- The network fence of
  [kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md)
  stays. This record opens no path between the VMs.

These parts of the replaced record do not change:

- Each agent sandbox gets default-deny networking. It connects only to what its
  grants allow.
- kore-prod cannot reach kore-agent-runner.
- Ansible from git makes each change to the VM.
- When the last lane moves into agent sandboxes, the worktrees, the checkouts and
  the bare agent tooling leave the VM.

### Open: how the lease works

This record does not decide these points. Each one needs its own decision before
a ticket builds it:

- What runs the agent sandboxes on kore-agent-runner.
- How agent-runtime reaches kore-agent-runner, and which network path that needs.
- How a lease starts and ends, and how much of the VM it can take while lanes
  still run there.

## Consequences

- kore-agent-runner gets no k3s agent of kore-nonprod, no taint and no kubelet
  reservation for a join.
- The tickets of the join are closed, with
  [test(host-node): live proof of Stage 2, the node joined with its taint and reservation and the service dark](https://github.com/corekraft/kore/issues/7389).
- The flag `epyc_network_agent_node_flag` and its firewall rules have no use. The
  flag stays off, and a later change removes the rules and their tests.
- An agent sandbox could ping another one in the spike. The node rule for this is
  gone with the role. The test stays on
  [test(agent-runtime): live proof that a sandbox gets no ICMP through and that another pod cannot use the token proxy](https://github.com/corekraft/kore/issues/8309),
  which needs a rewrite for Agent Substrate.
