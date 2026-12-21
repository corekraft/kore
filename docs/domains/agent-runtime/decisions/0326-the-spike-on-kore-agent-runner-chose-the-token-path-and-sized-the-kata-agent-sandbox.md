---
status: accepted
summary: The spike measured a Kata guest on standalone k3s: one pod field, a proxy pod for the token, 175 MiB idle and 375 MiB working per guest, 7 s boot, and a start rule of one guest every 3 s.
date: 2026-12-21
last-verified: 2026-12-21
---

# ADR 0326: The spike on kore-agent-runner chose the token path and sized the Kata agent sandbox

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

Refines: [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)

## Context

[Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
left a spike open. The spike ticket
[answer the seven questions of the spike on standalone k3s on kore-agent-runner](https://github.com/corekraft/kore/issues/7335)
holds each answer as a comment. Each comment has the commands and the numbers.

The spike ran on a standalone k3s v1.37.2+k3s1 on kore-agent-runner (24 CPUs,
about 60 GiB, AMD EPYC 7451, nested KVM on). The runtime was Kata Containers
4.5.0 as the RuntimeClass `kata-qemu-runtime-rs`, with the overhead of 320Mi
and 250m that the Kata chart sets. The namespace `agent-runner-spike` stayed at
the pod-security level `baseline` for the whole spike.

The pods of the memory,
boot, start-rate and NetworkPolicy points set limits, a non-root user, no
capabilities and no service-account token. The first pod of the pod-fields
point set only the RuntimeClass and limits. It ran as root with the default
capabilities, and it mounted the token of the default service account, which
has no rights. The k3s pod ran as root with the default capabilities and no
token. The host numbers are root reads that owner-relay ran and sent as lines.

The load of a "working" guest was a stand-in: a busy loop that holds 200 MiB.
The spike did not run a real Claude Code in a guest.

## Decision

Each row is a point of the spike. The last column links to the comment that
holds the commands and the numbers.

| Point                    | Decision                                                                                                                                                                                                                                                                                                                                                                                              | Measured                                                                                                                                                                                                                                                                                                                                                                                            | Comment                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Pod fields of a guest    | A guest pod sets `runtimeClassName: kata-qemu-runtime-rs` and `resources.limits` for memory and cpu. It sets `automountServiceAccountToken: false`.                                                                                                                                                                                                                                                   | Baseline accepted a pod with no other security field. The limits size the guest: memory equals the memory limit, and the vCPU count is the cpu limit plus 1. With no limits the guest has 2 GiB and 1 vCPU. The annotation `default_memory` changed nothing. Baseline still refuses `privileged`, `SYS_ADMIN`, `NET_ADMIN`, `hostNetwork`, `hostPID`, `hostPath` and an Unconfined seccomp profile. | [answer to the question of the pod fields](https://github.com/corekraft/kore/issues/7335#issuecomment-7896865648)                    |
| Token path               | The token sits in a proxy pod outside the sandbox pod. A NetworkPolicy of egress to the proxy pod and to DNS is the only way out of the sandbox. A sidecar does not work, because all containers of a pod share one VM. Form A, a base-URL rewrite (nginx), carries the model key. Form B, a forward proxy with TLS interception (mitmproxy), carries `gh` and `git`, which have no base-URL setting. | Form A: p50 51.2 ms against 88.1 ms direct, the proxy 17 MiB idle and 24 MiB under load, no CA in the guest. Form B: p50 105.6 ms, 59 MiB, a CA in the guest trust store. The key was in 0 files of the client and in 7 files of the proxy (the control of the scan).                                                                                                                               | [answer to the question of the token path](https://github.com/corekraft/kore/issues/7335#issuecomment-7892080318)                    |
| NetworkPolicy of a guest | The default-deny egress policy is the second wall for a guest.                                                                                                                                                                                                                                                                                                                                        | k3s enforces it on a Kata guest. The guest reached only the allowed pod and DNS. Three blocked connects to the internet, the node API port and the kubelet port were refused at once (curl code 7, 0.7 to 7 ms), and the REJECT counter of the pod chain rose by exactly 3. The control guest with no policy reached all of them.                                                                   | [answer to the NetworkPolicy check from a real guest](https://github.com/corekraft/kore/issues/7335#issuecomment-7897037916)         |
| Memory of a guest        | The record keeps the RuntimeClass overhead of 320Mi and 250m.                                                                                                                                                                                                                                                                                                                                         | Pss of the processes of a guest: idle 175 MiB (qemu 151 MiB, shim 18 MB, virtiofsd 6 to 7 MB), working 375 MiB (the same plus 200 MiB held). `kubepods.slice` grew by 256 MiB for each guest on average, and went back to its zero-guest value after the delete. `k3s.service` kept 46 MiB more. Ten guests did not cost more each than two.                                                        | [answer to the question of memory and boot time](https://github.com/corekraft/kore/issues/7335#issuecomment-7897034960)              |
| Boot time                | A guest takes about 7 s from create to Ready.                                                                                                                                                                                                                                                                                                                                                         | One guest at a time, 10 runs: p50 6979 ms to Ready, p50 7459 ms to the first `kubectl exec` (max 7859 ms). Nested KVM works.                                                                                                                                                                                                                                                                        | [answer to the question of memory and boot time](https://github.com/corekraft/kore/issues/7335#issuecomment-7897034960)              |
| Start rate of guests     | The runtime starts at most 4 guests at once, or one guest every 3 s. The warm pool refills at that rate.                                                                                                                                                                                                                                                                                              | 1 guest 7.7 s, 2 guests 8.5 s, 4 guests 10.9 s with no failure. 5 guests took up to 35 s with 4 failed starts, 6 guests 36 s, 8 guests 83 s. 8 guests started 3 s apart took 7.5 s each, with no failure.                                                                                                                                                                                           | [answer to the two points of the burst and of k3s in a guest](https://github.com/corekraft/kore/issues/7335#issuecomment-7897194427) |
| k3s next to Docker       | k3s and Docker share the host.                                                                                                                                                                                                                                                                                                                                                                        | Same iptables backend (`nf_tables`), no overlap of ranges, and every traffic path between pods, Docker containers and the host worked. Idle k3s used 754 MiB before Kata.                                                                                                                                                                                                                           | [answer to the question of k3s and Docker](https://github.com/corekraft/kore/issues/7335#issuecomment-7892130736)                    |
| Message, read and action | The runtime holds one `hc connect` stream for each agent sandbox. It reads `delivered` from the result of `terminal.send` and `read` from the next `working` event. `acted` needs a note of the agent to its parent.                                                                                                                                                                                  | Persistent stream, 20 sends: `read` p50 206 ms, send result p50 211 ms. One `kubectl exec` for each message: `read` p50 605 ms. A send during work is read 1.64 s later, so the result of `terminal.send` proves delivery and not reading.                                                                                                                                                          | [answer to the question of the message path](https://github.com/corekraft/kore/issues/7335#issuecomment-7892290261)                  |

The sizes of the record that this one refines stay: standard 2 vCPU and 2 GiB, live 4 vCPU and 6 GiB. The
sizes are limits of the pod. A guest of 2 vCPU has the cpu limit 1. A guest
of 4 vCPU has the cpu limit 3. The spike did not show that k3s runs in a guest,
so the live size does not go down.

### The start rate has a cause

The shim of Kata waits at most 10 s for the guest agent on vsock. When 5 or more
guests boot at once, the boot passes 10 s. The shim gives up, the pod gets a
`FailedCreatePodSandBox` event, and the kubelet starts the sandbox again. Each
failed round cost about 25 s. All 83 warning events of the runs say
`failed to connect to Vsock ... within 10s ... ECONNRESET`.

These causes did not match:

- A serial start in the shim: 4 guests at once ended within 0.9 s of each other.
- The workers of the kubelet: the scheduler placed all pods at 0.7 s.
- The unpack of the image: the container was Ready within 0.5 s of its sandbox,
  with the image on the host. A cold image was not tested.
- The CPU of the host: it was 58 to 70 % idle during the failures, with 0.2 %
  steal.

The spike did not find why a concurrent boot is slower while the CPU is idle.
Nested KVM is the likely cause. The setting `reconnect_timeout_ms` of Kata (3000
in the default file, 10 s in the log) is the knob to look at. It is a host
change, and this record does not make it.

## Consequences

- The runtime of the agent sandbox sets `runtimeClassName`, the limits and
  `automountServiceAccountToken: false` in each pod, and a NetworkPolicy of
  egress to the proxy pod. `baseline` needs no security field.
- The warm pool and the start of an agent sandbox follow the start rate: at most
  4 guests at once, or one every 3 s. A burst of starts above this rate costs
  25 s for each failed round. A pool that boots ahead of demand hides the wait
  from a user.
- Memory planning uses 175 MiB for an idle guest. It uses 375 MiB for a working
  guest that holds 200 MiB, plus the memory of the real agent. The load of a real
  Claude Code is not measured. At 375 MiB, 10 working guests use about 3.7 GiB
  (arithmetic, not measured).
- The token path ran with plain pods as the client, because KVM was not on yet.
  Only the NetworkPolicy was proven from a Kata guest. The path from a guest to
  the proxy pod, and the path with a real agent, are not measured.
- These points stay open, and
  [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
  lists each one:
  - The question of `hc machine add --via` from the owner's Mac (question 2).
  - Whether k3s runs in a guest. Under `baseline` it does not start:
    `failed to evacuate root cgroup: mkdir /sys/fs/cgroup/init: read-only file system`.
    The guest has the default capability set, a read-only cgroup mount and a
    read-only `/proc/sys`. It needs `privileged: true` inside the guest. The
    namespace that allows it, and an admission policy that requires
    `runtimeClassName: kata-qemu-runtime-rs` there, are a separate decision.
