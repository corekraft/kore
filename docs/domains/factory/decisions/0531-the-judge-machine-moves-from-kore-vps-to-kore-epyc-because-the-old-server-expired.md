---
status: accepted
summary: The judge machine moves from kore-vps to kore-epyc, because the old server expired. It keeps its own virtual machine, and no agent machine reaches it.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0531: The judge machine moves from kore-vps to kore-epyc, because the old server expired

Source: [Make the PR judge machine on kore-epyc](https://github.com/corekraft/kore/issues/10229), in [the plan for five-minute merges](https://github.com/corekraft/kore/pull/10180)

Changes the host of [The judge runs on its own virtual machine that no agent pane can reach](0246-the-judge-runs-on-its-own-virtual-machine-that-no-agent-pane-can-reach.md)

## Context

The judge ran on its own virtual machine, kore-judge, on the host kore-vps. The provider expired that server, and no playbook converges kore-vps now. See [Decide the seven host roles that no playbook applies after the kore-vps removal](https://github.com/corekraft/kore/issues/8175).

The host kore-epyc runs the prod and nonprod clusters and the agent runner as Incus virtual machines. A playbook makes kore-epyc from git, so the judge can return on a host that a playbook converges.

## Decision

The judge machine moves to kore-epyc. Its name, kore-judge, and its rules stay as [The judge runs on its own virtual machine that no agent pane can reach](0246-the-judge-runs-on-its-own-virtual-machine-that-no-agent-pane-can-reach.md) states them.

- The play for kore-epyc in `infra/hosts/vps/epyc.yaml` runs the role `judge` after the role `epyc-network`.
- The judge bridge is `incusbr-judge`, with the address 10.78.0.1. The judge VM takes 10.78.0.10.
- The firewall of kore-epyc lets the judge bridge ask the host for DNS and DHCP. It lets the judge bridge reach the internet and no other bridge and no tailnet address.
- No VM bridge forwards a new connection to the judge bridge. The agent runner bridge is one of them, so a pane cannot reach the judge.
- The firewall of kore-epyc forwards no tailnet connection to the judge VM. The judge VM gets no SSH server.
- The inventory names kore-judge with its address, reached through kore-epyc. No play connects to it, because the judge VM has no SSH server.
- The role runs at each converge of kore-epyc. No flag gates it yet.

## Consequences

- The judge VM exists after a converge of kore-epyc that the owner approves. A converge without the owner's approval changes nothing on kore-epyc.
- The move only adds a VM. The judge stores no data that we keep, so the move is reversible with a removal of the VM.
- The rule in [The judge runs on its own virtual machine that no agent pane can reach](0246-the-judge-runs-on-its-own-virtual-machine-that-no-agent-pane-can-reach.md) stays. This record changes only the host.
- The firewall still refuses each other bridge, so the rule that no agent pane reaches the judge holds.
- The capacity of kore-epyc for one more VM is not proven. The VM needs 2 CPUs, 4 GiB of memory and 40 GiB of disk.
- The merge key does not move with this record. Removing the key from the agent machine is a separate step that the owner approves.
