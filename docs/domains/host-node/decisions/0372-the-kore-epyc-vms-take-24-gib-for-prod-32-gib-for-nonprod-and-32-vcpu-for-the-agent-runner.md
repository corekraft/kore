---
status: accepted
summary: The kore-epyc VMs take 24 GiB for kore-prod, 32 GiB for kore-nonprod and 32 vCPU for kore-agent-runner, with the CPU weights unchanged; both memory sizes follow the need of Agent Substrate.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0372: the kore-epyc VMs take 24 GiB for prod, 32 GiB for nonprod and 32 vCPU for the agent runner

Source: [Agent Runner Migration Plan, section 9: the memory of each lane](../../../../infra/plans/28-agent-runner-migration.md#9-the-lane-of-stage-4-the-order-of-stage-5-and-the-memory-of-each-lane)

Refines: [kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md)

Refines: [kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod](0317-kore-agent-runner-becomes-the-tainted-agent-sandbox-node-of-kore-nonprod.md)

## Context

[kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md)
gave kore-prod 32 GiB, kore-nonprod 24 GiB and kore-agent-runner 24 vCPU.
[kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod](0317-kore-agent-runner-becomes-the-tainted-agent-sandbox-node-of-kore-nonprod.md)
kept those 24 vCPU.

The owner ordered new sizes on 2026-12-23. Facts on that day:

- kore-nonprod needs memory for Agent Substrate.
- kore-prod used about 12 GiB.

The sizing proposal of 2026-12-23 at 15:18Z gives the reason for the vCPU change, and the owner ordered the sizes after it:

- kore-agent-runner had a load of 30 to 160 that day, with 24 vCPU.
- kore-prod and kore-nonprod were almost idle.
- The host has 48 threads. The VMs share the CPU and do not reserve it, so the CPU weights protect kore-prod first.

## Decision

- Both memory sizes follow the need of Agent Substrate.
- kore-prod has 24 GiB of memory. It had 32 GiB.
- kore-nonprod has 32 GiB of memory. It had 24 GiB.
- kore-agent-runner has 32 vCPU. It had 24 vCPU. Its 60 GiB of memory does not change.
- The CPU weights do not change: kore-prod 1000, kore-nonprod 300, kore-agent-runner 50.
- The disks and the bridges do not change.
- The role `epyc-vms` and the host README carry these sizes. Each run of the role sets them again, so a branch that holds the old sizes sets the old sizes on the VMs.

## Consequences

- No peak of kore-prod over a workday is measured yet. A measurement runs until 2026-12-25T12:00Z. Until it ends, the 24 GiB of kore-prod rests on its use of about 12 GiB, not on a measured peak.
- The way back: kore-prod returns to 32 GiB if less than 4 GiB of its memory is available. The host has 125 GiB. Three VMs at 32 GiB, 32 GiB and 60 GiB would hold 124 GiB, so kore-nonprod must shrink first.
- The declared memory of the environment overlays, which feeds the capacity budget, still shows the old sizes until the memoryMB change lands. That change is tracked in [the VM sizes in git](https://github.com/corekraft/kore/issues/8717): prod 24576 MiB, nonprod 32768 MiB.
- No platform up runs on prod or nonprod before the memoryMB change is on main. The owner ordered this.
- The vCPU of the three VMs now sum to 56 on 48 threads. Under full load the CPU weights decide who gets the CPU.
- The limit for new work on kore-agent-runner stays at load 24 until someone measures more.
- The way back for the vCPU: kore-agent-runner returns to 24 vCPU in the role `epyc-vms`.
