---
status: proposed
summary: The owner chose Kata Cloud Hypervisor as the runtime of the agent sandbox. A live size of a 4Gi limit with 1224Mi of overhead, instead of 6 GiB, is proposed and not decided. Two real writers passed at that size. A sandbox has no Docker and no k3s inside, and a service that a task names runs beside the agent in the same sandbox.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0332: The agent sandbox runs on Kata Cloud Hypervisor, and a live size of a 4Gi limit is proposed

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

Refines: [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md) and [The spike on kore-agent-runner chose the token path and sized the Kata agent sandbox](0326-the-spike-on-kore-agent-runner-chose-the-token-path-and-sized-the-kata-agent-sandbox.md)

## Context

[Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
names Kata Dragonball as the runtime.
[The spike on kore-agent-runner chose the token path and sized the Kata agent sandbox](0326-the-spike-on-kore-agent-runner-chose-the-token-path-and-sized-the-kata-agent-sandbox.md)
measured Kata QEMU and names it. It keeps the live size at 4 vCPU and 6 GiB.
Later runs of the same spike measured the other runtimes and more real writers.
[The verdict of the sandbox comparison](https://github.com/corekraft/kore/issues/7335#issuecomment-7948854864) holds the full table.

The runtimes, on the same node. Each figure is from one series of runs.

| Point                                               | Cloud Hypervisor | QEMU      | Dragonball         |
| --------------------------------------------------- | ---------------- | --------- | ------------------ |
| Create to Ready, idle node, limit 6Gi, median of 5  | 10.2 s           | 12.4 s    | 12.3 s             |
| Create to Ready, idle node, limit 2Gi, median of 5  | 7.6 s            | 8.4 s     | 9.1 s              |
| Memory of an idle guest of 2 GiB (Pss, median)      | 180 MB           | 197 MB    | 168 MB             |
| Guests of 2 GiB held on the node                    | 95               | 95        | 95                 |
| `kubectl exec -i` input                             | complete         | complete  | cut at 65536 bytes |

The sources are
[the cold start at the live size](https://github.com/corekraft/kore/issues/7335#issuecomment-7935263156),
[the table of the runtimes](https://github.com/corekraft/kore/issues/7335#issuecomment-7909108513),
[the Cloud Hypervisor run of held guests](https://github.com/corekraft/kore/issues/7335#issuecomment-7944151092) and
[the input test](https://github.com/corekraft/kore/issues/7335#issuecomment-7911768782). Dragonball cuts the input with exit code 0 and
no error. QEMU and Cloud Hypervisor cannot run on one node with the current
configuration: a Cloud Hypervisor guest holds a lock on the shared guest image,
and no new QEMU guest starts
([the image lock](https://github.com/corekraft/kore/issues/7335#issuecomment-7942480284)).

The writers. Two writers on Dragonball were killed at the memory limit of their
pod, one at a limit of 6Gi and one at 5Gi, each with 200Mi of overhead
([the failure](https://github.com/corekraft/kore/issues/7335#issuecomment-7923970947)). On Dragonball the guest has
32 MiB more memory than the container limit, so the room for the processes of
the virtual machine is the overhead of the RuntimeClass less 32 MiB.
With a limit of 4Gi and an overhead of 1224Mi,
a real writer passed
([the first pass](https://github.com/corekraft/kore/issues/7335#issuecomment-7929210135)). One writer ran on Cloud Hypervisor, at a
limit of 5Gi. It passed and used at most 4273 MiB of host memory
([the run](https://github.com/corekraft/kore/issues/7335#issuecomment-7942805586)). Before the proof of this record, no writer
ran on Cloud Hypervisor at 4Gi.

## Decision

1. The runtime of the agent sandbox is Kata Cloud Hypervisor, the handler
   `kata-clh-runtime-rs`. The owner chose it on 2026-12-22. It replaces Kata
   Dragonball and Kata QEMU.
2. Proposed, not decided: the live size is a container limit of 4Gi and a
   RuntimeClass overhead of 1224Mi, with the cpu limit 3. It replaces the limit
   of 6 GiB. This record does not name the RuntimeClass of the live size.
3. The live size is not live before the owner answers on it. Its proof is one
   real writer session on Cloud Hypervisor at that size. The proof passes when
   all of these are true (it passed, see Proof):
   - The guest and the host count no `oom_kill`.
   - The processes of the virtual machine use at most 4620 MiB of host memory
     (Pss) in every sample. That is 700 MiB below the limit of the pod.
   - The commits leave the pod, and their tests pass outside the guest.
4. The pod fields other than `runtimeClassName`, the token path, the NetworkPolicy and the standard size of
   the refined record do not change.
5. An agent sandbox has no Docker and no k3s inside. This is the direction of
   the owner of 2026-12-22.
6. A backend test of Undercurrent that needs Docker runs in CI. The
   `undercurrent` job of `check.yml` starts PostgreSQL for it with
   Testcontainers. It does not run in a sandbox now: its database comes from one
   fixture, `PostgresForTests`, which takes no external database. A change of
   that fixture is
   [a ticket of the services](https://github.com/corekraft/kore/issues/8301).
7. A service that a task needs runs as a container beside the agent, in the same
   sandbox. The agent reaches it on `localhost`. A service container gets no
   privilege and no added capability. The owner agreed to this on 2026-12-22.
8. The data of a service lives only in the pod. The delete of the sandbox resets
   it. The runtime deletes the sandbox at the end of a run. This also applies
   after a failure, a timeout or a crash of the agent. The agent does not do the
   reset. The owner agreed to the services on the condition of this reset.
9. No service is a default. The start call names each service from a list that
   the runtime holds, and a caller cannot give an image. PostgreSQL is the only
   entry now. The owner decided on 2026-12-22 that PostgreSQL is optional.
10. The runtime holds one warm pool for plain sandboxes and one for sandboxes
    with PostgreSQL, which can be 0. The quota of a suborg counts the memory of
    the services.

The proof does not choose the runtime. It is the condition of the live size.
The record stays proposed until the owner answers on the live size.

## Proof

The proof passed on 2026-12-22, two times, with one guest at a time
([the result](https://github.com/corekraft/kore/issues/7335#issuecomment-7950888668)).
The runs used the spike RuntimeClass `kata-clh-runtime-rs-oh`.

| Condition                                        | Run 1     | Run 2     |
| ------------------------------------------------ | --------- | --------- |
| Writer session                                   | 8.5 min   | 31 min    |
| `oom_kill` of the guest, the pod and the host    | none      | none      |
| Largest sample of host memory (Pss), of 4620 MiB | 2931 MiB  | 4211 MiB  |
| Commits out of the pod                           | 2         | 3         |
| Tests outside the guest, failures                | 0 of 117  | 0 of 984  |

Run 2 repeated the work of
[the snapshot read route](https://github.com/corekraft/kore/issues/8137), which
killed a Dragonball writer. Its pod reached the memory limit many times, and
the kernel took back file cache each time.

## Consequences

- The proof comes from the split of the pod limit. The killed Dragonball pod of
  the same work had the same total of 5320 MiB, as 5Gi and 200Mi. The proof does
  not show that Cloud Hypervisor needs less memory than Dragonball.
- A writer cannot run a test that needs Docker. It gets that result from CI
  after its push.
- A service adds its memory limit to the pod. With PostgreSQL at 512Mi, the pod
  limit of the live size goes from 5320 MiB to 5832 MiB. This is arithmetic. The
  use of that memory is not measured.
- [The tickets of the services](https://github.com/corekraft/kore/issues/8294)
  hold the detail. This record starts no build.
- A writer at the live size can stay at the limit of its pod. The speed cost of
  that is not measured. Two writers of this size at the same time are not
  measured.
- The overhead is a field of the RuntimeClass. The live size and the standard
  size need two RuntimeClasses, because the standard size keeps 200Mi.
- The scheduler of k3s v1.37.2 counts the overhead twice. Until the upgrade that
  the refined record names, each sandbox of the live size takes 2448Mi of
  overhead in the count of the scheduler. This is arithmetic, not measured.
- The 30 second dial window of the Kata shim stays. A lone start on Cloud
  Hypervisor at 4Gi is not measured. It takes 10.2 s at 6 GiB, which is over the
  old floor of 10 s, and 7.6 s at 2 GiB. Two guests of the live size that start
  at once are not measured on Cloud Hypervisor, so one starts at a time until a
  test shows 0 failed starts.
- One node runs one of Cloud Hypervisor and QEMU.
- The Cloud Hypervisor process has a seccomp filter, all capabilities and no
  AppArmor profile
  ([the reading](https://github.com/corekraft/kore/issues/7335#issuecomment-7948068461)). This record does not change that.
- Not measured on Cloud Hypervisor: the return of freed guest memory to the
  host, and the start from a VM template.
- Dragonball is the runtime to measure again if the start time or the memory
  becomes the limit. It starts from a VM template in 2.3 to 3.1 s
  ([templating](https://github.com/corekraft/kore/issues/7335#issuecomment-7941549909)), or it returns freed memory
  ([the memory test](https://github.com/corekraft/kore/issues/7335#issuecomment-7939180865)), but not both: a templated sandbox gives no
  memory back. It needs the input rule first. The function for that rule is on
  main, and no adapter uses it yet
  ([the runtime never sends more than 60000 bytes in one exec stdin](https://github.com/corekraft/kore/pull/8285)).
- gVisor starts in 1.4 s and takes about a fifth of the memory. It is not the
  runtime, because it has no virtual machine boundary.
- Firecracker, krun and smolvm are not chosen. The verdict gives the reason for
  each.
