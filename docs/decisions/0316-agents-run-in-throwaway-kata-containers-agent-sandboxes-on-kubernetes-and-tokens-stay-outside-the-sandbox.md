---
status: accepted
scope: platform
summary: Each agent session runs in its own throwaway Kata Containers microVM (with the VMM Cloud Hypervisor, which the owner chose on 2026-12-22) on Kubernetes, built thin in Kore on the Agent Sandbox warm pool instead of adopting Agent Substrate, with its own hc for the owner's Herdr and no token inside it.
date: 2026-12-19
last-verified: 2026-12-22
---

# ADR 0316: Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox

Source: [Agent runtime charter](../domains/agent-runtime/CHARTER.md#what-it-offers)

Refines: [Containment comes from identities and a sandbox, not role guards](../domains/factory/decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md), [A session's token is made inside its launch wrapper from the identity store](../domains/factory/decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md) and [Grant decisions live in the Grants service and the record holds only the request and the policy](../domains/identity/decisions/0308-grant-decisions-live-in-the-grants-service-and-the-record-holds-only-the-request-and-the-policy.md)

- The microVM of an agent sandbox replaces the OS sandbox and the guards of the
  containment decision for a session that runs in an agent sandbox. The agent
  has full permissions inside, and its identity and grants still apply outside.
- No token enters the microVM. The token that the launch wrapper puts in the
  agent process stays outside the agent sandbox, and is added to each request
  on its way out.
- The grants of the `factory` suborg are one interim list until the Grants
  service is delivered. Identity owns and approves the list, as the Grants
  decision gives Identity the grants. The list ends when the Grants service
  is delivered.

## Context

Agent sessions run as hc terminals on kore-agent-runner. They share one kernel,
one filesystem and one network. Guards and an OS sandbox keep them apart, and
each guard is friction. A stray `pkill` once stopped two lanes
([Guard refuses pkill and killall, which stopped two lanes on kore-agents](https://github.com/corekraft/kore/issues/3795)).

The owner set the target in a grilling on 2026-12-19:

> agent runtime is the safe space to run agents. which means it's a locked-down place to run it, we grant what an agent access so that the agent can safely run their own work without worrying about leaks or anything. or even guards because it's running in a throwaway with all the nexessary permissions that it has.

> what I want is the agent-runtime can run my agents, however I can still connect to it much like I connect to agents right now on herdr-app so that I could still steer and have visibility

> agent-runtime is a first-class product that can be offered and not just a provisioned runtime.

The upstream project [Agent Substrate](https://github.com/agent-substrate/substrate/blob/main/README.md)
runs agent sandboxes on Kubernetes and adds credentials outside the agent
sandbox. It runs each agent in a gVisor sandbox or a Cloud Hypervisor microVM.
It does not use Kata Containers. It has no terminal path, so Herdr cannot show
its agent sandboxes.

Our choice is a Kata microVM. It matches the microVM path of Agent Substrate
and not its gVisor path. Dragonball, our VMM, is not a VMM of Agent
Substrate. Cloud Hypervisor, our fallback, is the VMM that Agent Substrate also
uses.

The upstream project [Agent Sandbox](https://github.com/kubernetes-sigs/agent-sandbox/blob/main/README.md)
(`kubernetes-sigs/agent-sandbox`) is a sandbox orchestrator for Kubernetes. It
has the resources Sandbox, SandboxTemplate, SandboxClaim and SandboxWarmPool.
The SandboxWarmPool keeps pre-warmed sandboxes, and a SandboxClaim takes one.
Agent Sandbox leaves the isolation to a runtime such as gVisor or Kata
Containers, which a pod selects with a `RuntimeClass`.

## Decision

The agent runtime is a domain with its own app, `apps/agent-runtime`.

| Question                  | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build or adopt            | Build a thin agent runtime on Kata Containers 4.5.0, with runtime-rs and the VMM Cloud Hypervisor (handler `kata-clh-runtime-rs`). The owner chose it on 2026-12-22 ([The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](../domains/agent-runtime/decisions/0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md)). It replaces Dragonball. Its precondition stays the 30 second agent dial window of the shim. Adopt Agent Sandbox for the warm pool, and build no pool in Kore. Pass 2 of the hill-climb measured the claim time of the warm pool with Agent Sandbox v1.0.15: a warm claim is Ready after 0.56 s at the median, and a cold claim after 15.6 s ([the claim-time comment](https://github.com/corekraft/kore/issues/7335#issuecomment-7911656191)). The install role is a separate pull request. Borrow tokens outside the agent sandbox from Agent Substrate. |
| Unit of isolation         | One agent sandbox for each session. It is never used again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Owner of an agent sandbox | A suborg. The factory's lanes are the `factory` suborg. The holder is the session or person that uses the agent sandbox at the moment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Steering                  | Each agent sandbox runs its own hc. A lead holds a grant to steer the writers it starts. No other agent sees an agent sandbox.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Owner visibility          | A sync on the owner's Mac adds each held agent sandbox as an hc machine and removes it when the agent sandbox ends. Only the owner's Mac gets this sync.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| How a lane asks           | Through the API: start, get, list and stop. `harness session spawn` calls the API.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Views                     | None. The list of agent sandboxes is a feature. Undercurrent and the Lanes product read it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Tokens                    | Each suborg brings its own model key in the secrets store. No token enters the microVM. A spike chooses how the token reaches the request.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Grants in the slice       | One interim list for the `factory` suborg: Anthropic, git on `corekraft/kore`, and `gh`. Identity owns and approves it. It ends when the Grants service is delivered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| End of an agent sandbox   | Archive, then destroy. The warm pool starts a new one. A held agent sandbox ends after 2 hours idle or 24 hours alive, and its holder gets `blocked: agent sandbox expired; start a new one with harness session spawn`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| What survives             | What the agent pushed through its grants, its OpenTelemetry data in the telemetry stack, and its transcript in SeaweedFS. The ledger keeps a pointer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Sizes                     | Standard: 2 vCPU and 2 GiB. Live: 4 vCPU and 6 GiB, lower if the spike shows k3s runs in the agent sandbox with no Docker. Both sizes stay: the spike measured memory under Kata, and a k3s guest costs about 1.6 GiB on the host. Warm pool: 2. Factory quota: 8.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Other suborgs             | Quota 0 until all factory lanes use the agent runtime.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## Consequences

- The agent in an agent sandbox has full permissions and needs no guards inside it.
- A spike comes first. It finds how Kata runs a pod on kore-agent-runner and
  how hc in the guest reaches Herdr. It also finds how a token reaches a
  request, and how much memory an agent sandbox uses.
- Each size, the warm pool and each quota is one number. A change applies to
  the next agent sandbox, so each number can go up or down without a stop.
- The warm pool is a SandboxWarmPool of Agent Sandbox. A start takes an agent
  sandbox with a SandboxClaim.
- Two tickets build the warm pool. They use these resources and build no pool:
  - [the warm pool that refills to 2 and stops at the quota](https://github.com/corekraft/kore/issues/7583)
  - [start claims a warm agent sandbox first and the pool refills after a claim or an end](https://github.com/corekraft/kore/issues/7342)
- The ticket [add the capability warm-pool to the capabilities file of the agent runtime](https://github.com/corekraft/kore/issues/7575)
  recorded the capability. Its entry stays.
- Agent sandboxes in kore-prod, and for suborgs other than `factory`, stay out
  of scope. Their capacity and capabilities do not exist yet.

## Results of the spike

The spike [answer the seven questions of the spike on standalone k3s on kore-agent-runner](https://github.com/corekraft/kore/issues/7335)
ran on a standalone k3s with Kata Containers 4.5.0. The namespace stayed at the
pod-security level `baseline`. The record
[The spike on kore-agent-runner chose the token path and sized the Kata agent sandbox](../domains/agent-runtime/decisions/0326-the-spike-on-kore-agent-runner-chose-the-token-path-and-sized-the-kata-agent-sandbox.md)
holds the decisions and the numbers. Each point below links to its comment.

- A NetworkPolicy covers the traffic of a guest. A default-deny egress policy
  let a Kata guest reach only the allowed pod and DNS. The guest got an
  immediate refusal for each of three blocked connects. The REJECT counter of
  the pod chain rose by 3. The control guest with no policy reached all targets
  ([answer to the NetworkPolicy check from a real guest](https://github.com/corekraft/kore/issues/7335#issuecomment-7897037916)).
- Memory and boot time on a nested KVM, which works. An idle guest uses 175 MiB
  and a working guest 375 MiB (Pss of qemu, shim and virtiofsd). The working
  load holds 200 MiB. A guest is Ready after 7.0 s at p50. It answers its first
  `kubectl exec` after 7.5 s
  ([answer to the question of memory and boot time](https://github.com/corekraft/kore/issues/7335#issuecomment-7897034960)).
- The pod fields of a guest. Only `runtimeClassName` differs from a
  plain pod. The spike used `kata-qemu-runtime-rs`. The limits size the guest
  ([answer to the question of the pod fields](https://github.com/corekraft/kore/issues/7335#issuecomment-7896865648)).
- The token path. A proxy pod outside the sandbox pod and an egress-only
  NetworkPolicy carry the token. The base-URL rewrite took 51.2 ms at p50,
  against 88.1 ms direct. The proxy uses 24 MiB under load
  ([answer to the question of the token path](https://github.com/corekraft/kore/issues/7335#issuecomment-7892080318)).
- Start rate: the shim waits 10 s for the guest agent on vsock. A burst of 5 or
  more guests boots slower than that, so the start fails and the kubelet
  retries it. 4 guests at once took 10.9 s, 8 guests at once took 83 s, and 8
  guests started 3 s apart took 7.5 s each. The rule of the pool is one guest
  every 3 s, or at most 4 at once. The comment has the proof
  ([answer to the two points of the burst and of k3s in a guest](https://github.com/corekraft/kore/issues/7335#issuecomment-7897194427)).
- The message path. A persistent `hc connect` stream reads a message in 206 ms
  at p50. `kubectl exec` for each message takes 605 ms
  ([answer to the question of the message path](https://github.com/corekraft/kore/issues/7335#issuecomment-7892290261)).
- k3s next to Docker. They share the iptables backend, and every traffic path
  worked ([answer to the question of k3s and Docker](https://github.com/corekraft/kore/issues/7335#issuecomment-7892130736)).
- k3s runs in a privileged guest. The node was Ready 27.9 s after the create of
  the pod. The pod needs four steps beyond `privileged: true`: `mknod /dev/kmsg`,
  and a guest `tmpfs` for `/var/lib/kubelet` and for `/var/lib/rancher/k3s`. The
  guest used 620 MiB inside and about 1.6 GiB on the host. The namespace
  `agent-runner-spike-priv` and its admission policy ran the proof
  ([the comment of the live proof](https://github.com/corekraft/kore/issues/8049#issuecomment-7898285109)).
- The capacity of the node. Three series ran 43, 89 and 95 guests with three
  RuntimeClass overheads. Each count is consistent with a scheduler that counts
  the overhead twice, and the node accounting counts it once. The role pins the
  overhead at 100m and 200Mi. The decision record of the spike holds the table,
  the cause and the planning rule.

## Result of the hill-climb of runtimes

Date: 2026-12-21. The hill-climb ran on the spike
[answer the seven questions of the spike on standalone k3s on kore-agent-runner](https://github.com/corekraft/kore/issues/7335).
[The comment of the final table](https://github.com/corekraft/kore/issues/7335#issuecomment-7909108513)
holds the numbers.
[The ruling of the owner](https://github.com/corekraft/kore/issues/7335#issuecomment-7909121722)
holds the choice.

The size was the standard size: 1 cpu and 2 GiB for the pod. The node had 24000m cpu and 60246Mi. Each idle value is the Pss median of 5 to
10 sandboxes after 60 s. Each cold start is 5 serial starts, from the create of
the pod to Ready.

| Runtime                    | Gate 1 to 5        | Pod cgroup holds the VMM | Idle Pss median                      | Cold start median / worst | Max warm                                                                | Scheduler cap               |
| -------------------------- | ------------------ | ------------------------ | ------------------------------------ | ------------------------- | ----------------------------------------------------------------------- | --------------------------- |
| smolvm 1.43.0              | Pass 1 to 5        | Fails                    | 168.8 MB                             | 2.0 s / 2.2 s             | 204 (arithmetic)                                                        | 95 at 100m overhead         |
| Kata Cloud Hypervisor      | Pass               | Pass                     | 180.2 MB                             | 7.6 s / 7.6 s             | 187 (arithmetic)                                                        | 95                          |
| Kata Dragonball            | Pass               | Pass                     | 168.1 MB (run of 95)                 | 9.1 s / 9.9 s             | 95 at 100m (scheduler), 107 at 50m (`max-pods`); about 200 (arithmetic) | 95 at 100m, 107 at 50m      |
| Kata QEMU                  | Pass               | Pass                     | 196.9 MB (190.7 MB in the run of 95) | 8.4 s / 9.2 s             | 95 measured, stop at the scheduler; 170 (arithmetic)                    | 95                          |
| gVisor runsc, systrap      | Pass (gVisor rule) | Pass                     | 23.2 MB                              | 1.4 s / 1.5 s             | 1486 (arithmetic)                                                       | 107 (max-pods, no overhead) |
| gVisor runsc, KVM platform | Pass (gVisor rule) | Pass                     | 22.7 MB                              | 1.4 s / 1.5 s             | 1514 (arithmetic)                                                       | 107 (max-pods)              |

The rows that did not run are Firecracker and krun. Both are "not run, time".
Pass 1 of the hill-climb ran none of these for any row:

- the claim time, because the Agent Sandbox controller was not installed (pass 2 measured it, below)
- the cold start at the live size
- the `hc connect` stream
- k3s in the guest
- the levers (balloon, KSM and templating)

The choice of 2026-12-21, which the owner replaced on 2026-12-22
(see the update of 2026-12-22):

- The winner is Kata Dragonball, as the RuntimeClass `kata-dragonball`. The
  two proofs below confirm the choice. Dragonball ties with the other Kata rows on the measured warm
  count (95, the stop of the scheduler). It wins on memory (168.1 MB per
  sandbox). The winner is a VM, so the line of this record that the microVM
  replaces the guards stays.
- The fallback is Kata Cloud Hypervisor. It has the best cold start and the
  best margin to the dial floor of the Kata rows (7.6 s, 180.2 MB). It has the
  same gate result. It stays the named fallback if a later proof of Dragonball
  fails.

The 30 second agent dial window is a precondition of the runtime. The ticket
[the role gives the Kata shim a 30 second agent dial window by a runtime configuration copy, so that two guests of the live size boot at once](https://github.com/corekraft/kore/issues/8077)
set `reconnect_timeout_ms = 30000` in a copy of the runtime configuration for
each Kata runtime-rs runtime
([the role gives the Kata shim a 30 second agent dial window by a runtime configuration copy](https://github.com/corekraft/kore/pull/8107)).
Without the window, the shim waits 10 s for the Kata agent, and a start in a
loaded node fails.

The cause of the slow concurrent boot is the floor of 10 s for
`reconnect_timeout_ms` in Kata 4.5.0. The shim gives up on the guest after 10 s,
while the host CPU is idle. [The spike record](../domains/agent-runtime/decisions/0326-the-spike-on-kore-agent-runner-chose-the-token-path-and-sized-the-kata-agent-sandbox.md#the-kata-dial-finding)
holds the cause. The ticket
[the role gives the Kata shim a 30 second agent dial window by a runtime configuration copy, so that two guests of the live size boot at once](https://github.com/corekraft/kore/issues/8077)
holds the fix.

Two proofs on the spike confirm Dragonball:

- First proof: [Two and five Kata Dragonball guests boot 3 s apart at the standard and live size, and 10 serial boots run under a cpu and disk load, with 0 failed starts](https://github.com/corekraft/kore/issues/7335#issuecomment-7910122115)
  - Two guests 3 s apart at the standard size were Ready after 8.3 to 9.2 s.
  - Five guests 3 s apart at the standard size were Ready after up to 14.1 s.
  - With a cpu and disk load, 10 serial boots took 9.8 s at worst. 3 boots at
    once took up to 12.8 s.
  - Two guests 3 s apart at the live size were Ready after 12.5 to 13.3 s.
  - The proof had 0 failed starts.
- Second proof: [The loaded refill test repeated under real setups on Kata Dragonball with the 30 s dial window passes with 0 failed starts](https://github.com/corekraft/kore/issues/7335#issuecomment-7910369196)
  - 5 sandboxes ran apt, mise, npm ci and a Gradle download.
  - 10 serial boots took 9.3 s at the median and 11.2 s at worst. 3 boots at
    once took up to 14.3 s.
  - The proof had 0 failed starts and 0 restarts. The load1 of the host was up
    to 11.56 on 24 cores.

The condition of this record is met: 10 Dragonball sandboxes booted while 5
others ran a busy setup, with 0 failed starts.

The proofs have two limits:

- The proofs have no Dragonball control from before the window at the live
  size.
- The load1 of the second proof stayed below the load1 of 17 of five real
  writers. The refill under five real sessions is not proved.

What stays open:

- The worst start of Dragonball in the run of 95 was 9.9 s. The agent dial
  floor is 10 s, so the margin is 0.1 s. The median margin is 0.9 s. The run
  was on an idle node, and boots fail when other guests work. The 30 second
  dial window covers this, and the two proofs above ran with it.
- 95 is the stop of the scheduler, not a memory limit. Under the Kubernetes
  v1.37 double count of the overhead, a Kata sandbox costs 50m of request and 2
  times 100m of overhead, which is 250m. So 95 fit on 24000m, and pod 96 stayed
  Pending with "Insufficient cpu". Pass 2 tried the overhead lever, and its
  result is below.
- The memory counts (about 205, 187 and 170) are arithmetic from MemAvailable.
  They are not measured. In the run of 95 Dragonball sandboxes, the lowest
  MemAvailable was 20.6 GiB, and the highest load1 was 10.44.
- smolvm fails the check of cgroup containment. The VMM runs in the cgroup of
  `k3s.service`, so the kubelet cannot bound or see its memory. smolvm also
  drops the stdin of `kubectl exec -i`.
- gVisor passes the gate and costs about 23 MB for each sandbox. It has no
  hardware boundary, because the host kernel serves the system calls of the
  Sentry. The hill-climb measured only idle. It measured no load of heavy
  system calls, and it did not compare the two platforms under load.

### Result of pass 2

Date: 2026-12-21. Pass 2 ran the seven steps below on the same spike. Each
statement links to its comment.

- **Overhead lever.** The RuntimeClass `kata-dragonball-oh` has the same
  handler, a cpu overhead of 50m and a memory overhead of 200Mi. With it, the
  run reached 107 Ready sandboxes at the standard size. The measured run had
  0 failed starts in 108 pods
  ([the lever result](https://github.com/corekraft/kore/issues/7335#issuecomment-7911235870)).
  - The stop is `max-pods` (110) minus 3 other pods. It is not cpu (158 by
    arithmetic) and not memory (139 by arithmetic).
  - The median start was 9.3 s and the worst start was 10.3 s. The median Pss
    was 168.0 MB.
  - The highest load1 of the node was 10.03, and the lowest MemAvailable was
    20.2 GiB
    ([the sampler numbers](https://github.com/corekraft/kore/issues/7335#issuecomment-7911269044)).
  - The cell of Dragonball in the table keeps 95 for the overhead 100m and
    gets 107 for the overhead 50m. A measured run meets the density target of 100.
- **Claim time.** Agent Sandbox v1.0.15 ran on Kata Dragonball at the standard
  size
  ([the claim-time result](https://github.com/corekraft/kore/issues/7335#issuecomment-7911656191),
  [the sampler numbers](https://github.com/corekraft/kore/issues/7335#issuecomment-7911676175)).
  - A warm claim is Ready after 0.56 s at the median. The first exec runs
    after 1.57 s.
  - A cold claim, with the pool empty, is Ready after 15.6 s at the median.
  - A pool of 5 is Ready after 16 s. After a claim, it is full again after 8 to
    9 s.
  - A warm claim keeps the pool name for its pod. To find the pod, use
    `status.sandbox.name` or the label `agents.x-k8s.io/claim-uid`.
- **Known limit of Dragonball: exec stdin.** On `kata-dragonball`,
  `kubectl exec -i` cuts stdin above about 64 KiB, in silence and with exit code 0.
  `kata-clh-runtime-rs` and `kata-qemu-runtime-rs` do not
  ([the stdin table](https://github.com/corekraft/kore/issues/7335#issuecomment-7911768782)).
  - The runtime sends at most 60000 bytes for each exec stdin. It checks a
    sha256 inside the guest.
  - The ticket
    [the runtime sends exec stdin in chunks of at most 60000 bytes and checks a sha256 in the guest](https://github.com/corekraft/kore/issues/8118)
    holds this work.
  - The limit does not change the winner.
- **hc in a Dragonball guest.** The agent in the test was a stand-in script,
  not a real Claude Code
  ([the hc result](https://github.com/corekraft/kore/issues/7335#issuecomment-7912267614)).
  - The read p50 was 211.9 ms.
  - A warm claim to the first read took 1.44 s at the median.
  - Open streams cost about 0.2 MB.
  - Use two streams: one sends and one watches. The sandbox image must hold hc.
- **k3s inside a Dragonball guest.** k3s runs in a Dragonball guest. The test
  used the privileged namespace. Its egress policy allows only TCP 80 and 443,
  and DNS to the cluster DNS
  ([the k3s result](https://github.com/corekraft/kore/issues/7335#issuecomment-7916009371)).
  - The guest needs three fixes inside the guest. Make the device node
    `/dev/kmsg` with `mknod`. Mount emptyDir volumes on the data directories.
    Set the kubelet configuration field `localStorageCapacityIsolation` to
    `false`.
  - The eviction manager of the kubelet does not work. The kubelet cannot map
    the root filesystem `kataShared`. A pod in the guest can fill the guest disk
    and memory, and only the limit of the guest stops it.
  - At the standard size (cpu 1, 2Gi), the API is ready 34.5 s after the pod
    create. The node is Ready after 36.5 s. One nested pod runs after 4 s. The
    shim Pss is 189 MB at Running, 725 MB at node Ready and 1527 MB later.
  - At the live size (cpu 3, 6Gi), the API is ready 26.5 s after the pod create.
    The node is Ready after 25.6 s. Three nested pods run 12.7 s after the first
    create. The shim Pss is 568 MB at Running, 896 MB at node Ready and 1747 MB
    under load.
  - The guest ports 22, 6443 and 10250 of the node stayed closed. So did the
    outer API address and the ports 22 and 18080 of the host gateway. The host
    got no new mount and no new `oom_kill`.
  - The test ran in a privileged pod. The product does not allow a privileged
    pod today.
- **The Agent Sandbox controller after the spike.** The controller of v1.0.15
  restricts its cache to named namespaces. The flag `--namespace` or the
  variable `WATCH_NAMESPACE` sets them, through `cache.Options.DefaultNamespaces`
  ([the source reading](https://github.com/corekraft/kore/issues/7335#issuecomment-7915595246)).
  - With the security context in place, a warm claim is Ready after 0.61 s
    ([the security proof](https://github.com/corekraft/kore/issues/7335#issuecomment-7916344892)).
  - With Roles in the sandbox namespaces in place of the cluster-wide rights, a
    warm claim is Ready after 0.58 s. The controller log has no `forbidden` line
    ([the rights proof](https://github.com/corekraft/kore/issues/7335#issuecomment-7916855890)).
  - The rule for the product: the controller needs no cluster-wide list or
    watch. Give it Roles in the sandbox namespaces only.
- **The NetworkPolicy of the controller.** The controller makes one
  NetworkPolicy for each SandboxTemplate
  ([the policy reading](https://github.com/corekraft/kore/issues/7335#issuecomment-7916958592)).
  - The policy has no port limit and no DNS rule. It does not except
    100.64.0.0/10. It lets a sandbox reach any public address on any port.
  - The rule for the product: the product keeps its own egress policy for the
    sandbox namespace. The policy allows only TCP 80 and 443, DNS to the
    cluster DNS, and the token proxy of the product. The token proxy is the
    proxy pod outside the sandbox pod that keeps the tokens outside the
    sandbox. The policy excepts the private ranges.

## Still open

- `hc machine add --via` from the owner's Mac. It needs the Mac and the address
  of a guest.
- A real Claude Code in a guest. Its status over OSC 7501 and its message path
  are not measured. The working guest of the spike is a stand-in.
  [The spike record](../domains/agent-runtime/decisions/0326-the-spike-on-kore-agent-runner-chose-the-token-path-and-sized-the-kata-agent-sandbox.md#ten-real-writer-sessions-in-kata-guests)
  holds the memory that ten real writer sessions used.
- The proof that the scheduler counts the overhead twice. The cause is a source
  reading, and the follow-up
  ([when the k3s stable channel ships Kubernetes v1.38 or later, upgrade the spike k3s, rerun one capacity series to confirm the single overhead count and review the overhead against 175 MiB](https://github.com/corekraft/kore/issues/8058))
  confirms it after the upgrade.
- Whether the product needs k3s, or any nested container runtime, in a sandbox.
  The live size (cpu 3, 6Gi, 4 vCPU) leaves 5.4 GB to the guest, and the guest
  eviction does not work. The decision needs its own record. The direction of
  the owner of 2026-12-22 answers it: no (see the update of 2026-12-22).

## Update of 2026-12-22

The owner chose Kata Cloud Hypervisor as the runtime
([The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](../domains/agent-runtime/decisions/0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md)).
The row "Build or adopt" of the decision says so. The measurements and the
choice above stay as the record of 2026-12-20 and 2026-12-21.

An agent sandbox has no Docker and no k3s inside. This is the direction of the
owner of 2026-12-22. It replaces the condition on k3s in the row "Sizes", and it
answers the open point on a nested container runtime. The k3s measurements above
stay as findings of the spike.

Each workload requests its shape through an API, and each worker gets its own
identity and grants. This replaces the fixed live size in the row "Sizes". The
same record holds the decision and the first tested preset.

## Update of 2026-12-20

The owner ordered an update of this record, not only a refinement. The first
version of 2026-12-19 chose smolvm. This version chooses Kata Containers. The
rule that tokens stay outside the sandbox does not change. The node decision
[kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod](../domains/host-node/decisions/0317-kore-agent-runner-becomes-the-tainted-agent-sandbox-node-of-kore-nonprod.md)
keeps its node, its taint and its default-deny networking.

What changed:

- The runtime is Kata Containers as the RuntimeClass `kata-dragonball`.
  The proofs of 2026-12-21 confirm Dragonball. Cloud Hypervisor is the fallback. The update of
  2026-12-20 named `kata-qemu-runtime-rs`, and the hill-climb of 2026-12-21
  changed it. The first version used smolvm.
- The warm pool is the SandboxWarmPool of Agent Sandbox. The first version
  borrowed the idea of a warm pool from Agent Substrate and built it in Kore.
- The Context no longer says that Agent Substrate uses gVisor or Kata. Its
  [README](https://github.com/agent-substrate/substrate/blob/main/README.md)
  names gVisor and Cloud Hypervisor microVMs.

Why Kata and not smolvm, as the sources read on 2026-12-20:

- Kata documents an install on k3s. The 3.x tree of kata-deploy has a
  [k3s overlay](https://github.com/kata-containers/kata-containers/tree/3.2.0/tools/packaging/kata-deploy/kata-deploy/overlays/k3s).
  The 4.x chart takes `k8sDistribution: k3s` in its
  [Helm configuration guide](https://kata-containers.github.io/kata-containers/helm-configuration/).
  The [Kubernetes guide of smolvm](https://github.com/smol-machines/smolvm/blob/main/docs/kubernetes.md)
  names no k3s.
- `kubectl exec` runs in a Kata guest. The
  [Kata minikube guide](https://github.com/kata-containers/kata-containers/blob/main/docs/install/minikube-installation-guide.md)
  shows it on a Kata pod. The Kubernetes guide of smolvm documents
  `kubectl port-forward` and does not document `kubectl exec`.
- Kata launched in December 2017, and its
  [home page](https://katacontainers.io/) names Baidu as a production user.
  Agent Sandbox names Kata Containers as a supported runtime in its
  [README](https://github.com/kubernetes-sigs/agent-sandbox/blob/main/README.md).
- smolvm has one main maintainer. One contributor made 2,380 commits, and the
  next contributor made 72
  ([contributors of smolvm](https://github.com/smol-machines/smolvm/graphs/contributors)).
- The releases of smolvm are not signed. The
  [release v1.43.0](https://github.com/smol-machines/smolvm/releases/tag/v1.43.0)
  holds the archives and a `checksums.sha256` file, and no signature file.
- The shim of smolvm 1.40.3 or earlier fails on containerd 2.3 and later. The
  Kubernetes guide of smolvm names the fix in version 1.40.4. The comparison of
  the owner reports that kore-agent-runner runs containerd 2.3.7.

smolvm also ships a containerd shim and a RuntimeClass, the same integration
point as Kata. So the choice does not depend on whether smolvm can run a pod as
a microVM. It depends on the points above. smolvm stays the tool on the owner's
Mac.
