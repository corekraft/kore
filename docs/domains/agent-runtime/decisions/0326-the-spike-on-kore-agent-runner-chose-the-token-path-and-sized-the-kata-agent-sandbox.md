---
status: accepted
summary: The spike measured a Kata guest on standalone k3s: one pod field, a proxy pod for the token, 175 MiB idle and 375 MiB working per guest, 7 s boot, and a start rule of one guest every 3 s for the small guests. Ten real writer sessions peaked at 0.6 to 2.1 GB in the guest and cost 2.6 to 4.4 GB of host memory each, so 6 GiB stays the live size. The 10 s floor of the Kata agent dial stops two live-size guests from booting at once, and a warm pool start waits for its fix.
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

The load of a "working" guest in the points of the table was a stand-in: a busy
loop that holds 200 MiB. A later step ran ten real writer sessions with Claude
Code in guests. "Ten real writer sessions in Kata guests" below holds that
result.

## Decision

Each row is a point of the spike. The last column links to the comment that
holds the commands and the numbers.

| Point                    | Decision                                                                                                                                                                                                                                                                                                                                                                                              | Measured                                                                                                                                                                                                                                                                                                                                                                                            | Comment                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Pod fields of a guest    | A guest pod sets `runtimeClassName: kata-qemu-runtime-rs` and `resources.limits` for memory and cpu. It sets `automountServiceAccountToken: false`.                                                                                                                                                                                                                                                   | Baseline accepted a pod with no other security field. The limits size the guest: memory equals the memory limit, and the vCPU count is the cpu limit plus 1. With no limits the guest has 2 GiB and 1 vCPU. The annotation `default_memory` changed nothing. Baseline still refuses `privileged`, `SYS_ADMIN`, `NET_ADMIN`, `hostNetwork`, `hostPID`, `hostPath` and an Unconfined seccomp profile. | [answer to the question of the pod fields](https://github.com/corekraft/kore/issues/7335#issuecomment-7896865648)                    |
| Token path               | The token sits in a proxy pod outside the sandbox pod. A NetworkPolicy of egress to the proxy pod and to DNS is the only way out of the sandbox. A sidecar does not work, because all containers of a pod share one VM. Form A, a base-URL rewrite (nginx), carries the model key. Form B, a forward proxy with TLS interception (mitmproxy), carries `gh` and `git`, which have no base-URL setting. | Form A: p50 51.2 ms against 88.1 ms direct, the proxy 17 MiB idle and 24 MiB under load, no CA in the guest. Form B: p50 105.6 ms, 59 MiB, a CA in the guest trust store. The key was in 0 files of the client and in 7 files of the proxy (the control of the scan).                                                                                                                               | [answer to the question of the token path](https://github.com/corekraft/kore/issues/7335#issuecomment-7892080318)                    |
| NetworkPolicy of a guest | The default-deny egress policy is the second wall for a guest.                                                                                                                                                                                                                                                                                                                                        | k3s enforces it on a Kata guest. The guest reached only the allowed pod and DNS. Three blocked connects to the internet, the node API port and the kubelet port were refused at once (curl code 7, 0.7 to 7 ms), and the REJECT counter of the pod chain rose by exactly 3. The control guest with no policy reached all of them.                                                                   | [answer to the NetworkPolicy check from a real guest](https://github.com/corekraft/kore/issues/7335#issuecomment-7897037916)         |
| Memory of a guest        | The RuntimeClass overhead is pinned at 100m and 200Mi.                                                                                                                                                                                                                                                                                                                                                | Pss of the processes of a guest: idle 175 MiB (qemu 151 MiB, shim 18 MB, virtiofsd 6 to 7 MB), working 375 MiB (the same plus 200 MiB held). `kubepods.slice` grew by 256 MiB for each guest on average, and went back to its zero-guest value after the delete. `k3s.service` kept 46 MiB more. Ten guests did not cost more each than two.                                                        | [answer to the question of memory and boot time](https://github.com/corekraft/kore/issues/7335#issuecomment-7897034960)              |
| Boot time                | A guest takes about 7 s from create to Ready.                                                                                                                                                                                                                                                                                                                                                         | One guest at a time, 10 runs: p50 6979 ms to Ready, p50 7459 ms to the first `kubectl exec` (max 7859 ms). Nested KVM works.                                                                                                                                                                                                                                                                        | [answer to the question of memory and boot time](https://github.com/corekraft/kore/issues/7335#issuecomment-7897034960)              |
| Start rate of guests     | The runtime starts one guest of the live size at a time, each when the guest before it is Ready, until [the role gives the Kata shim a 30 second agent dial window](https://github.com/corekraft/kore/issues/8077) is proven. The warm pool refills at that rate. The measured small guests started at most 4 at once, or one guest every 3 s.                                                        | 1 guest 7.7 s, 2 guests 8.5 s, 4 guests 10.9 s with no failure. 5 guests took up to 35 s with 4 failed starts, 6 guests 36 s, 8 guests 83 s. 8 guests started 3 s apart took 7.5 s each, with no failure.                                                                                                                                                                                           | [answer to the two points of the burst and of k3s in a guest](https://github.com/corekraft/kore/issues/7335#issuecomment-7897194427) |
| k3s next to Docker       | k3s and Docker share the host.                                                                                                                                                                                                                                                                                                                                                                        | Same iptables backend (`nf_tables`), no overlap of ranges, and every traffic path between pods, Docker containers and the host worked. Idle k3s used 754 MiB before Kata.                                                                                                                                                                                                                           | [answer to the question of k3s and Docker](https://github.com/corekraft/kore/issues/7335#issuecomment-7892130736)                    |
| Message, read and action | The runtime holds one `hc connect` stream for each agent sandbox. It reads `delivered` from the result of `terminal.send` and `read` from the next `working` event. `acted` needs a note of the agent to its parent.                                                                                                                                                                                  | Persistent stream, 20 sends: `read` p50 206 ms, send result p50 211 ms. One `kubectl exec` for each message: `read` p50 605 ms. A send during work is read 1.64 s later, so the result of `terminal.send` proves delivery and not reading.                                                                                                                                                          | [answer to the question of the message path](https://github.com/corekraft/kore/issues/7335#issuecomment-7892290261)                  |

The sizes of the record that this one refines stay: standard 2 vCPU and 2 GiB, live 4 vCPU and 6 GiB. The
sizes are limits of the pod. A guest of 2 vCPU has the cpu limit 1. A guest
of 4 vCPU has the cpu limit 3. The spike showed that k3s runs in a
privileged guest, with four extra steps and a host cost of about 1.6 GiB. So the
live size does not go down.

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

The first runs did not find why a concurrent boot is slower while the CPU is
idle. A later step found the cause of the 10 s. The setting
`reconnect_timeout_ms` of Kata has a floor of 10 s. "The Kata dial finding"
below holds the finding. The fix is a host change, and this record does not
make it.

### k3s inside a guest

The decision
[may the spike create a privileged namespace with an admission policy, to test k3s inside a Kata guest](https://github.com/corekraft/kore/issues/8049)
allowed one test. The namespace `agent-runner-spike-priv` has the pod-security
level `privileged`. A policy there refuses a pod without
`runtimeClassName: kata-qemu-runtime-rs`, a `hostPath` or `persistentVolumeClaim`
volume, and a host namespace. The policy refused seven test pods with its own
message. RBAC and the API refused the ephemeral container before the policy ran.
The proof is in
[the comment of the live proof](https://github.com/corekraft/kore/issues/8049#issuecomment-7898285109).

k3s runs in a privileged guest. The node was Ready 27.9 s after the create of
the pod, with `coredns` and `local-path-provisioner` Running in the guest. It
needs four steps beyond `privileged: true`:

1. `mknod /dev/kmsg c 1 11` in the guest. The privileged guest has no
   `/dev/kmsg`, and the kubelet needs it.
2. `/var/lib/kubelet` on a guest `tmpfs` (an `emptyDir` with `medium: Memory`).
   On virtiofs the kubelet cannot find the device of the directory.
3. `/var/lib/rancher/k3s` on a guest `tmpfs`, for the default overlay
   snapshotter. Overlay does not mount on virtiofs (`invalid argument`).
4. The data of k3s lives in guest memory: 456 MiB of the 1 GiB `tmpfs` after two
   minutes. It counts against the memory limit of the guest.

`privileged_without_host_devices = true` held: the privileged guest listed 15
devices against 163 on the host, and had no `kvm`, `vhost-net`, `vhost-vsock`,
`net/tun`, `sda` or `fuse`. A k3s guest used 620 MiB inside and about 1.6 GiB on
the host after two minutes. An idle guest uses about 175 MiB on the host. The
native snapshotter with a `tmpfs` kubelet directory is not measured.

### The capacity of the node

Three series started one small guest every 3 s until the scheduler refused one.
Each guest requests 50m and 32Mi and has the limits 1 cpu and 512Mi. The node
has 24 cpu and 60246Mi allocatable, and 3 other pods that request 200m and
140Mi. Each series changed the RuntimeClass overhead. The comments of the three
series hold the rows
([first series](https://github.com/corekraft/kore/issues/7335#issuecomment-7897807928),
[second series](https://github.com/corekraft/kore/issues/7335#issuecomment-7898542170),
[third series](https://github.com/corekraft/kore/issues/7335#issuecomment-7899183332)).

| Series | Overhead    | Guests that ran | Limit  | Cost of a guest, node accounting | Cost of a guest, consistent with the scheduler | Count if the overhead counts twice | Count if it counts once   |
| ------ | ----------- | --------------- | ------ | -------------------------------- | ---------------------------------------------- | ---------------------------------- | ------------------------- |
| 1      | 250m, 320Mi | 43              | cpu    | 300m, 352Mi                      | 550m, 672Mi                                    | 43 by cpu, 89 by memory            | 79 by cpu, 170 by memory  |
| 2      | 100m, 320Mi | 89              | memory | 150m, 352Mi                      | 250m, 672Mi                                    | 95 by cpu, 89 by memory            | 158 by cpu, 170 by memory |
| 3      | 100m, 200Mi | 95              | cpu    | 150m, 232Mi                      | 250m, 432Mi                                    | 95 by cpu, 139 by memory           | 158 by cpu, 259 by memory |

In each series the number of guests equals the count of the limiting resource
under "the overhead counts twice". No count under "the overhead counts once"
matches. The result is consistent with a double count. No log of the scheduler
proves it.

The time to Ready of the last 10 guests rose from 7.8 s to 9.1 s over
90 guests. `kubepods.slice` grew by about 154 MiB for each guest in all three
series. No `FailedCreatePodSandBox` appeared.

The node and the scheduler disagree. At the peak of each series
`kubectl describe node` counted the overhead once. It showed 13100m (54 %) of
cpu in series 1, 31468Mi (52 %) of memory in series 2, and 14450m (60 %) of cpu
in series 3. The scheduler refused the next guest in each series. A plain pod that
requested 200m also stayed Pending in series 1, with 10.9 cores free by the
count of the node.

### The cause of the double count

The decision
[why the scheduler counts the Kata RuntimeClass overhead twice, and whether an upstream fix exists](https://github.com/corekraft/kore/issues/8055)
and its brief
[Why does the k3s v1.37.2 scheduler count the Kata overhead twice? Do we keep the pin, switch off a gate, or wait for a fixed k3s?](https://github.com/corekraft/kore/issues/8057)
hold the finding. This is the source reading of the researcher of the decision.

- Since Kubernetes v1.37.0 the kubelet writes the pod-level
  `status.allocatedResources` with the overhead inside it. The scheduler takes
  the largest of the spec, the actuated and the allocated requests of the pod,
  and then adds `spec.overhead` again.
- Pull request
  [fix: overestimation of the pod's resource footprint for multi-container pods undergoing a resize](https://github.com/kubernetes/kubernetes/pull/140047)
  added this in v1.37.0. The gate `InPlacePodLevelResourcesVerticalScaling` is
  Beta and on by default since v1.36.
- The reports
  [Scheduler counts a Pod's RuntimeClass overhead twice when the Pod-level status fields are set](https://github.com/kubernetes/kubernetes/issues/143257)
  and
  [[PodLevelResources] Double-counting Pod Overhead](https://github.com/kubernetes/kubernetes/issues/139627)
  describe the same effect. The first one has a reproduction on k3s v1.37.1.
- The pull request
  [Fix scheduler overhead deferred resize](https://github.com/kubernetes/kubernetes/pull/144295)
  fixes it in Kubernetes v1.38.0. The researcher found no backport to v1.37.x.
  On the day of the brief, k3s stable carried v1.37.4, which has the bug.

The live read on the decision confirms the first half of the chain. At the
overhead 250m and 320Mi, a Kata guest with the requests 50m and 32Mi showed
`status.allocatedResources` of 300m and 352Mi. A plain pod showed its own
request only
([the live read](https://github.com/corekraft/kore/issues/8055#issuecomment-7898703364)).
The second half, that the scheduler adds the overhead again, is the
researcher's reading of the source. The spike did not measure it.

### The decision on the overhead

- The role pins the RuntimeClass overhead at 100m and 200Mi
  ([the role pins the Kata RuntimeClass overhead at 100m and 200Mi and recreates the immutable RuntimeClass when it differs](https://github.com/corekraft/kore/pull/8056)).
  The measured fixed cost of an idle guest is about 175 MiB. The follow-up
  reviews the overhead against it.
- No feature gate changes. Switching off the gate is a host change and a restart
  of k3s.
- The upgrade of k3s to Kubernetes v1.38 or later is a follow-up
  ([when the k3s stable channel ships Kubernetes v1.38 or later, upgrade the spike k3s, rerun one capacity series to confirm the single overhead count and review the overhead against 175 MiB](https://github.com/corekraft/kore/issues/8058)).
- Until the upgrade, the planning rule is: guests that fit = (allocatable -
  requests of other pods) / (request of a guest + 2 x overhead). With the
  requests 50m and 32Mi that gives 95 guests on this node. A guest that
  requests 1 cpu and 2Gi would give about 19 by cpu (arithmetic, not measured).

### Ten real writer sessions in Kata guests

The spike ran ten real writer sessions with Claude Code in Kata guests. The
combined result and the sizing are in
[the combined comment of the writer-memory measurement](https://github.com/corekraft/kore/issues/7335#issuecomment-7904948842).
The two batches are in
[the comment of batch 1](https://github.com/corekraft/kore/issues/7335#issuecomment-7904225318)
and
[the comment of batch 2](https://github.com/corekraft/kore/issues/7335#issuecomment-7904916071).

**Method.**

- The guests had the live size: cpu 3 and memory 6Gi, so 4 vCPU and 6 GiB in
  the guest.
- The ten sessions ran in two batches of five guests that worked together.
- A guest started only when the guest before it was Ready. Each guest waited
  idle on a start file. One `kubectl exec` wrote the start file in all five
  guests of a batch.
- Each guest did its setup, ran `claude -p` with `claude-sonnet-5-5` at the
  effort high, and ran the acceptance commands of its ticket. The brief was
  "tests first, no push, no pull request, stop when the acceptance commands
  pass".
- The model key went through a host proxy. Every request was `POST /v1/messages`
  and every answer was 200.
- The guest memory is `MemTotal - MemAvailable` every 5 s. The host memory is
  the Pss of `qemu-system`, `virtiofsd` and the shim. A root sampler of
  owner-relay read it every 10 s. `virtiofsd` maps the guest memory that it
  shares with `qemu-system`, so the sampler adds the three.
- "MB" is the kB value of `/proc` divided by 1000. "GiB" divides it by 1 048 576.
- The baseline is the same prompt for the grants ticket on the host, with no
  guest.

**Result.** The guest peak is the highest memory in the session phase. The host
Pss is the peak for the guest.

| Batch | Session                                                                                                                                                                                   | Counted as passed | Guest peak | Host Pss |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ---------- | -------- |
| 1b    | [feat(agent-runtime): hold each size, the warm pool, each quota and each expiry as one number](https://github.com/corekraft/kore/issues/7337)                                             | yes, 3 of 3       | 1 662 MB   | 3 778 MB |
| 1b    | [feat(agent-runtime): the four states of an agent sandbox and the only moves between them](https://github.com/corekraft/kore/issues/7338)                                                 | yes, 3 of 3       | 1 521 MB   | 3 756 MB |
| 1b    | [feat(agent-runtime): the SandboxCluster port and an in-memory fake, with the model of an agent sandbox](https://github.com/corekraft/kore/issues/7339)                                   | yes, 3 of 3       | 1 679 MB   | 3 014 MB |
| 1b    | [feat(agent-runtime): the interim grants of the factory suborg as one list that Identity approves](https://github.com/corekraft/kore/issues/7355)                                         | yes, 3 of 3       | 1 657 MB   | 3 748 MB |
| 1b    | [feat(agent-runtime): a scan that reads the whole guest and finds the needles that the platform holds](https://github.com/corekraft/kore/issues/7358)                                     | yes, 3 of 3       | 1 716 MB   | 3 121 MB |
| 2     | [feat(agent-runtime): the pod manifest of one agent sandbox, with the toleration, the size and no secret](https://github.com/corekraft/kore/issues/7359)                                  | yes, 3 of 3       | 1 750 MB   | 4 168 MB |
| 2     | [feat(agent-runtime): start the apps/agent-runtime Kotlin service dark behind the flag agent-runtime.sandbox-api](https://github.com/corekraft/kore/issues/7336)                          | yes, 3 of 3       | 1 936 MB   | 4 351 MB |
| 2     | [feat(ci): check.yml and full.yml run the tests of apps/agent-runtime and count their Gradle results](https://github.com/corekraft/kore/issues/8061)                                      | no                | 2 121 MB   | 4 322 MB |
| 2     | [feat(host-node): the role pins the Kata RuntimeClass overhead at 100m and 200Mi and recreates the immutable RuntimeClass when it differs](https://github.com/corekraft/kore/issues/8054) | no                | 611 MB     | 2 568 MB |
| 2     | [the change of the pull request that makes `kore local up` skip each local sops decrypt that has no age identity](https://github.com/corekraft/kore/pull/8000)                            | yes, 7 tests      | 1 766 MB   | 4 010 MB |
| base  | the grants ticket on the host, with no guest                                                                                                                                              | yes, 3 of 3       | 1 774 MB   | none     |

All ten sessions did their ticket work. Eight sessions count as passed. The CI
wiring session and the role pin session do not count as passed:

- **The CI wiring session.** The first acceptance command, `mise run test-integration`,
  failed in the guest with exit 1. `mise run` needs the whole toolchain of
  `.mise.toml`, and the setup installed only node, npm and gradle. The `grep` and
  `git status` commands exit 0, but they do not run the tests. The new spec ran
  after the measured phases and 2 of 2 tests passed.
- **The role pin session.** The check, `test-related` on the changed files, exited 0 and ran
  no test. It printed "No affected test files found". The 2 integration specs of
  the session ran after the measured phases and 16 of 16 tests passed. The
  `ansible-playbook --check` part of the ticket is not measured.

Setup took 191 to 213 s in every guest, with cold caches. The sessions took 184
to 1 423 s.

**Sizing.**

- **Guest memory.** The guest peak was 0.6 to 2.1 GB. The highest peak was 2.12
  GB, which is 35 % of 6 GiB. The Kotlin sessions peaked at 1.5 to 1.9 GB. The
  Gradle daemon used about 0.7 GB, the Kotlin daemon 0.4 to 0.5 GB and Claude
  Code 0.14 to 0.19 GB. The TypeScript type check (`tsc`) peaked at 1.1 to 1.5
  GB.
- **The live size.** **6 GiB stays the live size.** No session ran at 4 GiB.
  An idle 4 GiB guest boots as fast as an idle 6 GiB guest (10.9 s against 11.0
  s). These numbers do not justify a change.
- **The standard size.** A 2 GiB guest is smaller than the highest peak. This
  record does not change the standard size.
- **Host memory for a working guest.** Each working guest took 2.6 to 4.4 GB of
  Pss. The mean of the ten is 3.7 GB. An idle guest takes about 175 MiB. The same
  session with no guest takes 1.8 GB. The host figure stays at its high-water
  mark while the guest runs, because the guest has no balloon.
- **Host memory for five working guests.** Five working guests took 17 to 20
  GiB of the 37.6 GiB that were free. This is the measured figure. The node
  held five working guests at once and no more.
- **Host memory for more working guests.** The counts below are arithmetic.
  They are not measured. The node held five working guests at once in the
  measurement. The figures of 7 to 8, 9 and 10 working guests are not
  measured. The cases divide 37.6 GiB of free memory by the host cost of a guest:
  - Largest guest, 4.15 GiB, and no headroom: about 9 working guests.
  - Mean guest, 3.5 GiB, and no headroom: about 10 working guests.
  - The node keeps 8 GiB free, which is the floor of the stop rule: 7 to 8
    working guests.
  - The node keeps 12 GiB free: about 7 working guests.
- **CPU.** Five working guests reached a load average of 1 minute of 17.4 to
  17.8. The stop rule of the measurement was 18, so the measurement did not go
  beyond five guests. A sixth guest was not tried.
- **The stop rule.** The 18 is the stop rule of the measurement. It is not a
  capacity limit of the node, which has 24 cores. The session phase used 21 to
  49 % of the 4 vCPU on average. It peaked at 48 to 88 %.

**The limits of the measurement.**

- The tickets were small. The sessions took 3 to 24 minutes, with one try for
  each ticket.
- The caches were cold in every guest. A run with warm caches was not made.
- No ticket needed Docker.
- No more than five guests ran at once.
- No session ran at 4 GiB.
- The setup differs from a lane. The guests had only node, npm and gradle of
  `.mise.toml`, and no `hc` and no `gh`.
- The `ansible-playbook --check` part of the role pin ticket is not measured.
- The token counts of the settings session and the grants session are not valid for sizing. Their
  result JSON shows only the last turns. The memory, cpu and time figures of
  the two sessions are valid.

### The Kata dial finding

The shim of Kata gives up on a guest after 10 s. This is a hard floor of
`reconnect_timeout_ms` in the source of Kata 4.5.0. The function
`ConnectConfig::new` in
[the connect code of the agent socket](https://github.com/kata-containers/kata-containers/blob/4.5.0/src/runtime-rs/crates/agent/src/sock/mod.rs)
sets `MIN_RECONNECT_TIMEOUT_MS` to 10 000 and takes the larger value. So the
shim uses 10 000 and never the value 3000 of the default file.
[The vsock connect loop](https://github.com/kata-containers/kata-containers/blob/4.5.0/src/runtime-rs/crates/agent/src/sock/vsock.rs)
tries until the budget ends. The causes are in
[the comment of the cause of the 10 s](https://github.com/corekraft/kore/issues/7335#issuecomment-7903640989).

The boot time rises with the memory of the guest. A guest of 512 MiB to 2 GiB
boots in about 8.4 s. A guest of 4 GiB or 6 GiB boots in 10.9 s to 11.0 s. A
guest of 8 GiB fails by itself.

A lone guest of the live size booted in 11 s in 3 runs of 3. So the agent
answers after an estimated 9 to 10 s of the 10 s budget. The estimate is 11 s
minus about 1 s for the start of the container. The spike did not measure the
agent time itself.

The runs of the live size with other guests on the node:

| Run                                               | Create to Ready                            | Failed starts                  |
| ------------------------------------------------- | ------------------------------------------ | ------------------------------ |
| 5 sleep-only guests, one after the other          | 10.9 to 11.2 s                             | 0 of 5                         |
| 2 guests, 3 s apart, 3 runs                       | 12.1 to 275.1 s                            | 5 of 6 guests, up to 11 starts |
| Batch 1, first try, earlier guests in their setup | 11.1 s, 37.5 s, 6 min 55 s (guests 1 to 3) | guest 2: 1, guest 3: 17        |
| Batch 1b, pre-boot, earlier guests idle           | 11.0 s, 12.1 s, 38.1 s, 12.3 s, 61.2 s     | 2 of 5 guests                  |
| Batch 2, pre-boot                                 | 11.1 s, 12.3 s, 12.3 s, 12.2 s, 12.1 s     | 0 of 5 guests                  |

Idle guests that already exist can push a new boot over the 10 s budget in
some cases. A pre-boot of the guests lowers the failures. It does not remove
them.

The root sampler of owner-relay ran during the batches and did not run during
the probes. So the measurement cannot separate the effect of the sampler from
the effect of the number of guests.

**The fix.** The ticket
[feat(host-node): the role gives the Kata shim a 30 second agent dial window by a runtime configuration copy, so that two guests of the live size boot at once](https://github.com/corekraft/kore/issues/8077)
is the fix. It needs a host step. The proof is a probe with two overlapping
guests of the live size. The expected result is 0 failed starts and 11 to 20 s
from create to Ready for both guests.

**The rule.** A start of the warm pool waits for the fix. Until the proof of that
ticket, one guest of the live size starts at a time. The next guest starts when
the guest before it is Ready. A batch of five guests then takes about one
minute to start.

The small guests keep one guest every 3 s in the row "Start rate of guests".
That rate does not hold at the live size. In the probe, 5 of 6 guests had failed
starts with 2 guests 3 s apart.

### The end of the spike

The end steps of the spike run at one of two times. The first is the proof of
[feat(host-node): the role gives the Kata shim a 30 second agent dial window by a runtime configuration copy, so that two guests of the live size boot at once](https://github.com/corekraft/kore/issues/8077).
The second is 2026-12-23T00:45Z. The earlier of the two times applies. The spike
gets one token renewal, only for that proof.

The end steps are the removal steps of
[The spike token file of kore-agent-runner is a recorded exception to secrets living only in the store, ending with the spike](../../secrets/decisions/0324-the-spike-token-file-of-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-with-the-spike.md).

## Consequences

- The runtime of the agent sandbox sets `runtimeClassName`, the limits and
  `automountServiceAccountToken: false` in each pod, and a NetworkPolicy of
  egress to the proxy pod. `baseline` needs no security field.
- The warm pool and the start of an agent sandbox follow the start rate of the
  live size. One guest starts at a time, each when the guest before it is Ready,
  until the fix of the Kata dial window is proven.
  The small guests started one guest every 3 s, or 4 at once. A burst of starts
  above the start rate costs 25 s for each failed round. A pool that boots ahead
  of demand hides the wait from a user.
- At the live size, a start of the warm pool waits for the fix of the Kata dial
  window. Until the proof of that fix, one guest starts at a time. The next
  guest starts when the guest before it is Ready.
- Memory planning uses 175 MiB for an idle guest. For a working guest with a real
  writer session, it uses the measured figures. The guest peak is 0.6 to 2.1 GB.
  The host cost is 2.6 to 4.4 GB, with a mean of 3.7 GB. The stand-in figure of
  375 MiB does not apply to a real session.
- The node held five working guests at once in the measurement. Any count above
  five is arithmetic and is not measured.
- The token path ran with plain pods as the client, because KVM was not on yet.
  Only the NetworkPolicy was proven from a Kata guest. The writer sessions sent
  their model requests through a host proxy, and every answer was 200. The path
  from a guest to the proxy pod is not measured.
- The capacity of the node follows the planning rule in "The decision on the
  overhead". The scheduler counts the overhead twice until k3s ships Kubernetes
  v1.38 or later. A smaller request per guest, or a lower overhead, holds more
  guests.
- k3s runs in a privileged guest with four steps beyond `privileged: true`. The
  runtime that starts such a guest needs the privileged namespace with its
  policy. It also needs `mknod /dev/kmsg c 1 11` and two guest `tmpfs` mounts.
- These points stay open, and
  [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
  lists each one:
  - The question of `hc machine add --via` from the owner's Mac (question 2).
  - A real Claude Code in a guest: its status and its message path. The spike
    measured its memory. "Ten real writer sessions in Kata guests" holds the
    result.
  - The proof of the fix of the Kata dial window, the probe with two overlapping
    guests of the live size.
  - The proof of the double count in the scheduler, and the result of the
    upgrade of k3s.
