---
status: accepted
summary: The owner decided that a start with no size gets 4 vCPU and 4 GiB, that 2 GiB is not offered yet, that shapes go up to 6 GiB, that each agent sandbox gets 1224Mi of RuntimeClass overhead until a run proves less, and that at most 4 sandboxes of 4 GiB run at once on the node.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0334: A start with no size gets 4 vCPU and 4 GiB, and each agent sandbox gets 1224Mi of overhead

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

Refines:

- [The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md)
- [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
- [The spike on kore-agent-runner chose the token path and sized the Kata agent sandbox](0326-the-spike-on-kore-agent-runner-chose-the-token-path-and-sized-the-kata-agent-sandbox.md)

## Context

[The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md)
tests one preset, a 4Gi limit with 1224Mi of overhead. It keeps a standard size
with 200Mi of overhead, and it leaves open what a start with no size gets. No run
proved 200Mi for a writer on Cloud Hypervisor, and no real task ran at 2 GiB.
The kernel killed two writers with 200Mi on another runtime, Dragonball.

The earlier records set a standard size of 2 vCPU and 2 GiB. The spike ran at
most four workers of the 4 GiB preset at once on this node. No run above 6 GiB
passed: the spike found that a guest of 8 GiB on Kata QEMU fails to boot. The
live size before the preset was 6 GiB.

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

- The new default replaces the standard size of 2 vCPU and 2 GiB in the three
  refined records. It also replaces point 4 of the record of the runtime choice,
  as far as that point keeps the standard size. No real task ran at 2 GiB.
- The ceiling is 6 GiB, because no run above it passed. The one larger guest of
  the spike, of 8 GiB, failed to boot.
- The count of 4 is the largest count of 4 GiB workers that the spike ran.
- One RuntimeClass serves all shapes now. The two classes that the refined record
  names are not necessary until a smaller overhead is proven.
- A sandbox with no named size holds 5320 MiB of the node without services, and
  not 2 GiB with 200Mi. So fewer sandboxes run at the same time.
- The limit of 4 is a count for this node. A different node needs its own count.
- Admission applies the two limits. Until Lanes has its adapter, the runtime
  applies them in a local stand-in.
- Shapes above 4 GiB have no proof of their own.
- This record turns no flag on.
