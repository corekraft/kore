---
status: accepted
summary: The KS-7 box kore-epyc splits into a prod k3s VM, a non-prod k3s VM and an agents VM on one Incus thin pool, ranked by CPU weight, with the agents able to reach non-prod and the prod registry but nothing else on prod.
date: 2026-12-11
last-verified: 2026-12-11
---

# ADR 0257: kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host

Source: [`infra/plans/23-undercurrent-on-corekraft.md` § Cutover](../../../../infra/plans/23-undercurrent-on-corekraft.md#cutover)

Refines [The VPS host is converged by an Ansible playbook in the repository](0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md) and [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md).

## Context

kore-vps (ns511389, KS-LE-2) has 8 threads and 64 GiB. k3s runs on the host, and the agents VM shares the same CPU and memory, with only CPU and IO weights between them. Live proofs run against the same cluster that serves prod.

The owner rented a second box, ns546037 (KS-7): an AMD Epyc 7451 with 24 cores and 48 threads, 128 GiB of memory and two 512 GB NVMe disks. On 2026-12-11 the owner chose the layout below, chose to build it through the repository and not by hand, and named the box `kore-epyc`. kore-vps stays prod until a later cutover. This decision does not move anything.

## Decision

- **Disks.** Debian 13 on software RAID1 across both NVMe disks: `/boot` 1 GiB, `/` 30 GiB on the LVM volume `vg/root`, 4 GiB swap on each disk. The rest of the volume group `vg` holds one Incus LVM thin pool of about 425 GiB.
- **Three VMs on one pool**, each a Debian 13 cloud image:

  | VM              | vCPU | Memory  | Disk    | CPU weight | Purpose                              |
  | --------------- | ---- | ------- | ------- | ---------- | ------------------------------------ |
  | `kore-prod`     | 12   | 32 GiB  | 100 GiB | highest    | prod k3s, holds Kore's registry      |
  | `kore-nonprod`  | 12   | 24 GiB  | 60 GiB  | middle     | non-prod k3s, where live proofs run  |
  | `kore-agent-runner` | 24   | 60 GiB  | 220 GiB | lowest     | agent sessions                       |

  The host keeps 4 threads and 8 GiB. With full disks, the VMs take 390 GiB of the pool, and 35 GiB stays free. So a thin volume that fills up does not stop the others. A snapshot takes space from the same free part. The 390 GiB includes a second disk of 10 GiB for `kore-nonprod`, for the state of Agent Substrate actors. One agent sandbox lives at a time, so a smaller disk is enough, and a larger disk can follow. With a loop file, that state and the system would share the root disk.
- **CPU is overcommitted on purpose.** The VMs have 48 vCPUs and the host has 44 threads after its reserve. CPU weight, not pinning, sets the order under contention: prod first, then non-prod, then the agents. An idle VM's CPU stays usable by the others.
- **The agents VM gives back space.** Its disk has discard on, so blocks a guest frees return to the thin pool, and the agents prune old worktrees on a schedule.
- **Network isolation.** Each VM is on its own Incus bridge. The host firewall lets the agents VM open connections to `kore-nonprod` and to the registry port of `kore-prod`, and to nothing else on `kore-prod`. Prod and non-prod cannot reach the agents VM.
- **The repository builds it.** A playbook for `kore-epyc` and its own inventory entries converge the host and the VMs. It reuses the host roles that do not assume kore-vps, and never runs against ns511389.

## Consequences

- Live proofs stop sharing a cluster with prod. Non-prod is a second, smaller cluster on the same box, so a proof that saturates it slows prod only through the shared host, and the weights hold prod first.
- The agents lose CPU first under load. That is the accepted price of 48 vCPUs on 44 threads.
- The capacity budget of [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md) applies per k3s VM after the cutover, with the VM's memory as its node memory.
- Everything here acts on a first install, so it is proved by a live run on `kore-epyc` while it is empty, before merge, as [A first-install change that no flag can hold proves itself on an empty target](../../../decisions/0248-a-first-install-change-that-no-flag-can-hold-proves-itself-on-an-empty-target.md) requires.
- The cutover of prod from kore-vps to `kore-prod`, and the end of kore-vps, are separate decisions.
