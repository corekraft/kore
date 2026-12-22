---
status: accepted
summary: The owner decided that a start with no size gets 4 vCPU and 4 GiB, that 2 GiB is not offered yet, that shapes go up to 6 GiB, that each agent sandbox gets 1224Mi of RuntimeClass overhead until a run proves less, and that at most 4 sandboxes of 4 GiB run at once on the node.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0334: A start with no size gets 4 vCPU and 4 GiB, and each agent sandbox gets 1224Mi of overhead

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

Refines: [The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md)

## Context

[The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md)
tests one preset, a 4Gi limit with 1224Mi of overhead. It keeps a standard size
with 200Mi of overhead, and it leaves open what a start with no size gets. No run
proved 200Mi for a writer on Cloud Hypervisor, and no real task ran at 2 GiB.
The kernel killed two writers with 200Mi on another runtime, Dragonball.

The owner answered the open questions on 2026-12-22.

## Decision

1. A start that names no size gets 4 vCPU and 4 GiB. Its cpu limit is 3.
2. A size of 2 GiB is not offered. It comes back after a real light task passes
   at that size.
3. A caller can request a larger shape, up to 6 GiB of memory.
4. Each agent sandbox gets 1224Mi of RuntimeClass overhead, until a run proves
   that a smaller overhead is safe.
5. At most 4 sandboxes of 4 GiB or more run at the same time on the node. The
   limit of 8 sandboxes stays as a backstop.
6. No second spike runs now. The measurements that need one wait.

## Consequences

- One RuntimeClass serves all shapes now. The two classes that the refined record
  names are not necessary until a smaller overhead is proven.
- A sandbox with no named size holds 5320 MiB of the node without services, and
  not 2 GiB with 200Mi. So fewer sandboxes run at the same time.
- The limit of 4 is a count for this node. A different node needs its own count.
- Admission applies the two limits. Until Lanes has its adapter, the runtime
  applies them in a local stand-in.
- Shapes above 4 GiB have no run of their own.
- This record turns no flag on.
