---
status: superseded
superseded-by: docs/domains/host-node/decisions/0433-kore-agent-runner-stays-separate-from-kore-nonprod-and-agent-runtime-leases-its-agent-sandboxes-from-it.md
summary: kore-agent-runner joins kore-nonprod as a worker node that runs only agent sandboxes, keeps its memory and lowest CPU weight, and replaces its VM network fence with default-deny networking for each sandbox.
date: 2026-12-19
last-verified: 2026-12-19
---

# ADR 0317: kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod

Superseded by: [kore-agent-runner stays separate from kore-nonprod, and agent-runtime leases its agent sandboxes from it](0433-kore-agent-runner-stays-separate-from-kore-nonprod-and-agent-runtime-leases-its-agent-sandboxes-from-it.md)

Source: [Agent runtime charter](../../agent-runtime/CHARTER.md#next-to-other-domains)

Refines: [kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md)

## Context

[Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
needs a Kubernetes node with KVM and room for the agent sandboxes. The owner
said:

> it's really the intent of kore-agent-runner from the name itself it should be the place where kore runs the agents to build the software [...] my only concern is that it shouldn't introduce a downtime.

Facts on 2026-12-19:

- Nested KVM is on in the kore-epyc host, and `/dev/kvm` is in kore-nonprod,
  kore-prod and kore-agent-runner.
- The host has about 6 GiB of memory free. All other memory is given to the
  three VMs, so a VM cannot grow without more hardware.
- kore-nonprod has about 9 GiB free, enough for 3 or 4 agent sandboxes.
  kore-agent-runner has about 36 GiB free and runs about 18 sessions.

## Decision

- kore-agent-runner joins kore-nonprod as a worker node. A taint keeps every
  pod off it except agent sandboxes.
- It keeps its 24 vCPU, its 60 GiB and the lowest CPU weight of
  [kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md).
- The network fence changes. kore-nonprod can reach kore-agent-runner for the
  kubelet and the cluster network. Each agent sandbox gets default-deny
  networking. It connects only to what its grants allow. kore-prod still cannot
  reach kore-agent-runner.
- Ansible from git makes the change, as for every host change.
- While lanes still run on the VM outside agent sandboxes, the kubelet reserves their
  memory. The reservation goes down as each lane moves. When the last lane
  moves, the worktrees, the checkouts and the bare agent tooling leave the VM.

## Consequences

- No step stops a running lane. Each step can go back:
  `k3s-agent-uninstall.sh` removes the node, and the firewall change only adds
  a rule.
- A clash between the k3s and Docker network rules on the VM is the main risk.
  The spike checks it first, with a canary that uninstalls k3s and restores the
  saved rules if a lane loses its network.
- Agent sandboxes in kore-prod need another decision and capacity that does not
  exist yet.

## Note of 2026-12-24

- [refactor(host-node): remove the unused Kata agent sandbox node role](https://github.com/corekraft/kore/pull/8452)
  removed the Kata node role. No code on main makes this node today.
- The join of kore-agent-runner to kore-nonprod has not happened. It needs the
  owner's own yes.
- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](../../agent-runtime/decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
  says that Agent Substrate runs each agent sandbox. The place of its
  workers is open. No plan or record on main decides the node that the workers
  run on yet.
