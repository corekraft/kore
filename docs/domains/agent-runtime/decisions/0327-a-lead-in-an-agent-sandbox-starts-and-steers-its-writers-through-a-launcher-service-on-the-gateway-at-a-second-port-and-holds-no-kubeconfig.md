---
status: proposed
summary: A lead session in an agent sandbox starts, reads and talks to its own writers through a launcher service outside the sandbox on the gateway address at a second port, which finds the lead by its pod IP, serves only the writers that this lead started, and opens pull requests and posts the lane record through helpers outside.
date: 2026-12-21
last-verified: 2026-12-21
---

# ADR 0327: A lead in an agent sandbox starts and steers its writers through a launcher service on the gateway at a second port, and holds no kubeconfig

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 4](../../../../infra/plans/28-agent-runner-migration.md#stage-4-one-lane-moves)

Refines: [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)

- A lead in an agent sandbox starts, reads and talks to its writers through one
  launcher service outside every sandbox. The lead holds no kubeconfig.
- The service serves a lead only the writers that this lead started.
- The pull requests of a lead, and the lane record of a lead, go out through
  helpers outside the sandbox. A sandbox still holds no token.

## Context

The parent decision is
[Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md).
It says that a lead holds a grant to steer the writers it starts. It also says
that no other agent sees an agent sandbox. It does not say how a lead that runs
in a sandbox steers them. The first customer of the runtime asked for a lead that runs
in the runtime itself, after the writers
([the first sandbox writer row](https://github.com/corekraft/kore/issues/7335)).

The spike shows what is missing:

- **The launcher is a host command.** The spike has one shell command on its
  host, and the repository does not hold it. It has the verbs launch, status,
  screen, send, attach, fetch, push and end. It runs `kubectl` with a kubeconfig
  of a service account of the namespace `agent-runner-spike`
  ([the access tasks and the kubeconfig of the spike session](https://github.com/corekraft/kore/pull/7949)).
  A kubeconfig holds a token, and no token enters a sandbox. So a lead in a
  sandbox cannot run this command.
- **One path leads from a sandbox to the host.** It is the token proxy on the
  gateway address of the pod network, on one port. The proxy forwards only
  `POST` to the two messages paths. It accepts only sources in the pod range
  ([the measurement proxy of step P1](https://github.com/corekraft/kore/issues/7335#issuecomment-7902049505),
  [the start of the proxy](https://github.com/corekraft/kore/issues/7335#issuecomment-7902083121)).
- **The NetworkPolicy of the namespace allows only that path.** It allows the
  proxy address and port, and DNS. It also allows TCP 80 and 443 to the
  internet outside the private ranges
  ([the design of the writer sessions](https://github.com/corekraft/kore/issues/7335#issuecomment-7902020687)).
  A guest on a default-deny policy reached only the allowed pod and DNS. Each
  blocked connect got an immediate refusal, such as the node API port and the
  kubelet port
  ([the NetworkPolicy check from a real guest](https://github.com/corekraft/kore/issues/7335#issuecomment-7897037916)).
- **A sandbox has no GitHub token.** The writer sessions of the spike had no
  `gh`, no git token and no push. They cloned the public repository
  anonymously
  ([the design of the writer sessions](https://github.com/corekraft/kore/issues/7335#issuecomment-7902020687)).
  A helper outside pushes branches and opens pull requests.
- **Exec stdin is cut at about 64 KiB on Dragonball.** The cut is silent, and
  the exit code is 0
  ([the stdin table](https://github.com/corekraft/kore/issues/7335#issuecomment-7911768782)).
  The ticket
  [the runtime never sends more than 60000 bytes in one exec stdin](https://github.com/corekraft/kore/issues/8118)
  holds the rule for the chunks.
- **The lane record of the spike is a host job.** The job reads the notes of
  the lead and the writers that run. It refuses a record that holds a path, an
  email address or a token. It posts at most once in 4 minutes through a
  workflow dispatch with the GitHub token of the host. A lead in a sandbox has no
  token and no `gh` for this.

The runtime already has the part that decides who may see a sandbox. The
`Caller` of the runtime has an id, a suborg and the set of sandboxes it steers.
[`Visibility`](../../../../apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/access/Visibility.kt)
shows a sandbox to its holder or to a caller that steers it. Any other caller
gets the answer "not found", the same as for a sandbox that does not exist.

## Decision

### 1. How a lead starts, reads and talks to its writers

**Recommendation: a launcher service on the gateway at a second port.**

The service runs outside every sandbox, on the gateway address of the pod
network, as the token proxy does. It listens on one more port. It holds the
credentials for the cluster, so the lead holds none.

- **Verbs.** The service offers start, status, screen, send and end. It offers
  two more verbs, publish and record, which parts 3 and 4 explain. The
  interactive attach stays with the owner's Herdr, as
  [the decision on agent sandboxes](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
  says.
- **Who the caller is.** The service reads the source address of the request. It
  asks the cluster for the running pod that has this address. It accepts the
  request only when that pod is a lead sandbox of the `factory` suborg. The
  service then builds the `Caller` of that lead.
- **The grant.** The grant to steer is the `steers` set of the `Caller`, as
  `Visibility` reads it. A writer that a lead starts has this lead as its
  holder. The service shows a lead only these writers. A name of another
  writer gets the answer "no writer of this lead has this name; run status to
  see the writers of this lead".
- **No state in the service.** The writer pod carries a label that names its
  starter. The service rebuilds who owns which writer from the cluster. A
  restart of the service loses nothing.
- **A start can run again.** A start with a name that this lead already used
  gives back the writer that exists. It never starts a second writer. A send
  carries a message id, and the service does not paste an id twice.
- **The limits of the spike stay.** The service starts one guest of the live
  size at a time. The record
  [the spike on kore-agent-runner chose the token path and sized the Kata agent sandbox](0326-the-spike-on-kore-agent-runner-chose-the-token-path-and-sized-the-kata-agent-sandbox.md)
  sets this rule. The service refuses a start above the quota of the suborg. It
  sends at most 60000 bytes for each exec stdin, in chunks, with a sha256 check
  in the guest.

The transport costs little. A message through `kubectl exec` has a `read` at
605 ms at the median. A persistent `hc connect` stream has it at 206 ms
([the message path](https://github.com/corekraft/kore/issues/7335#issuecomment-7892290261)).
The stream saves about 400 ms for each message. The spike did not measure a
lead, so this record treats the gain as small.

**The other options, and what each costs:**

| Option                                                    | What it costs                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A restricted kubeconfig for the lead                      | It puts a token in the sandbox, which the rule of the runtime forbids. The Kubernetes rights cannot say "only the writers that this lead started", because a right names a pod in advance. A right to run `exec` in the namespace reaches every sandbox, including the other leads. The cluster API address needs a hole in the NetworkPolicy.                                                                                 |
| An hc relay between the sandboxes                         | It needs a path from one sandbox to another, which breaks the rule that no sandbox sees another. It needs a second identity check inside the sandbox. The product has not measured `hc machine add --via` or a real lead that works over the stream. The reading of a message is faster, but the gain is small. A later change can move the transport of the service from `exec` to the stream and keep the verbs of the lead. |
| A direct call from the lead to the writer (SSH or a port) | It needs ingress rules between sandboxes and a key or a token in each sandbox. It breaks the same rule as the relay and adds a secret.                                                                                                                                                                                                                                                                                         |
| A lead that stays on the host                             | It needs no change. It keeps the host guards, the shared kernel and the shared filesystem that the runtime exists to remove. The first customer asked for the opposite. This option stays as the way back.                                                                                                                                                                                                                     |

### 2. The NetworkPolicy change, and who applies it

The change adds one egress rule for the pods of a lead. The rule allows the
gateway address on the launcher port. It goes in a second NetworkPolicy that
selects only the pods with the label of a lead. NetworkPolicies add up, so the
policy of the namespace stays as it is. A writer pod gets no rule for the
launcher port, and the cluster refuses its connect.

The host owner applies the change, as a step of the host role. The decision
[Host and k3s changes follow the same safety patterns and run in a maintenance window](../../host-node/decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md)
sets the window. The lead never applies it. A policy that a lead could change
would not limit the lead.

The same step starts the service on the gateway address. Two probes follow it,
the same kind as the probes of the token path. A pod of a lead reaches the new
port. A pod of a writer gets a refusal on it, and on a third host port.
[The probe of the closed ports](https://github.com/corekraft/kore/issues/7335#issuecomment-7914695033)
shows the form of such a probe.

The order of the steps puts a gate first, because the service trusts the source
address:

1. **The forged-address gate.** It has two parts:
   - A probe from a pod shows that a guest cannot send a packet from another
     address. It also shows that the guest cannot change its ARP entry or its
     MAC address on the pod bridge.
   - The pod manifest drops `NET_RAW` and `NET_ADMIN` on every sandbox pod, for
     leads and for writers. The probe runs again after the drop.

   A writer could forge the address of its own lead. So the writers need the
   drop as much as the leads.

2. **Service and policy.** The host owner applies the second NetworkPolicy and
   starts the service, as part 2 says.
3. **First lead.** The first lead starts and uses the service.

Step 2 does not start before step 1 passes. If the probe fails, no lead uses
the service.

### 3. How a lead gets its own pull requests opened

**Recommendation: the helper outside, as for writers.**

The lead calls the
`publish` verb with a branch and the arguments of `harness pr open`. The service
takes the branch from the sandbox as a git bundle, with a sha256 check. A helper
outside holds the GitHub credential. The helper pushes the branch and opens the
pull request. It acts as the GitHub App of the lane, as
[GitHub App per Lane Plan](../../../../infra/plans/27-github-app-per-lane.md)
sets. The lead never sees the credential.

The helper refuses a branch that is not a branch of this lane. It also refuses
a branch of a writer that this lead did not start. The refusal names the branch
and says which branches the lead may publish. A second `publish` of the same
branch and commit gives back the first pull request.

**The other option: a forward proxy for `git` and `gh`.** The spike measured it
as form B of the token path. It adds 105.6 ms at the median and 59 MiB, and it
needs a CA in the trust store of the guest
([the token path](https://github.com/corekraft/kore/issues/7335#issuecomment-7892080318)).

The lead would then run `git push` and `gh pr create` itself. The proxy must
read the path of every `gh` call to limit the lead. The CA lets the proxy read
all traffic of the guest. The helper has a smaller reach, so it is the
recommendation.

### 4. How the progress of a lead reaches the lane record of Undercurrent

**Recommendation: the lead sends its part to the service, and the service posts
the record.** The `record` verb takes the goal, the state now, the blockers, the
asks and the pull requests of the lead, as a small JSON. The service adds the
rows of the writers from the cluster, so a lead cannot invent a writer row.

The service runs the checks of the spike job: a size limit, and a refusal of a
path, an email address and a token. A refusal names the field and says what to
remove.

The service posts through the helper outside, at most once in 4 minutes for each
lane. The gap is 4 minutes, not 10. The owner needs the screen to show data no
older than 5 minutes. A post every 10 minutes cannot keep that age. The service
posts the same record to the same screen, so it keeps the same gap as the lane
job.

One loop, `harness cockpit watch`, posts the lane job and the factory job. The
loop runs on the agent host and posts each record every 4 minutes. Thus the top
line and the lane row stay within 5 minutes.

The loop skips a post while a run of either post workflow waits or runs. It
stops at a hold file. It does not post a lane row whose last activity is 30
minutes old or older. The screen then marks the row silent, so it never shows an
old time as new.

owner-main decided on 2026-12-24 that the lane `undercurrent` can post on a
schedule. The decision is for that lane only and for nonprod only. The loop
posts it at most once in 4 minutes. The reason: the size of the answer depends
on the number and the size of the rows. It does not depend on how often the loop
posts them. On 2026-12-22, owner-relay, acting owner-main,
[allowed 5 lane names instead of 3](https://github.com/corekraft/kore/issues/8199#issuecomment-7965365657).

This follows the decision
[Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md).
That decision keeps the credential outside the agent. It redacts in the
publisher.

**The other options:**

| Option                                           | What it costs                                                                                                                                                                     |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The service reads a record file in the sandbox   | It needs an `exec` into the sandbox of a lead at each post. It reads data that an untrusted agent wrote, so the same checks run anyway. It gives the lead no answer on a refusal. |
| The lead posts to Undercurrent through the proxy | It needs a new grant, a new path from the sandbox and a credential for Undercurrent in the proxy. It needs a change of Undercurrent before the lane record exists in the product. |

## Consequences

- The lead holds no kubeconfig and no GitHub token. The only new way from the
  sandbox to the host is one port that carries named verbs.
- The identity of a lead is its pod address. A guest that can forge a source
  address could act as its lead. A writer could then steer the writers of its
  own lead, and start more. The spike did not test this. The pod manifest has
  no security context today, so it does not drop `NET_RAW` or `NET_ADMIN`.
- No lead uses the service before step 1 of the order of the steps ends. The
  first lead is not an exception. A writer could forge the address of its own
  lead.
- The service is one point of failure for every lead. When it stops, a lead
  cannot start or reach a writer, and the writers keep running. The lead gets
  the refusal "the launcher service does not answer; wait, then run status
  again". It does not retry in a loop.
- The service keeps the limits of the host command. These are a quota, a start
  rule for the live size and a limit on the size of a message. Each limit is one
  setting of the runtime.
- This record changes no code and no configuration. Each part has its own ticket. The tickets are the gate of step 1, the service, the policy step of the host owner, the helper, and the record job.

## What stays open

- **The growth of the table record.** The table record keeps each changed
  content. It has no retention limit.
- **Where the service runs.** The spike runs a process on the host. The product
  could run it as a pod outside the sandbox namespace, in `apps/agent-runtime`.
  A host process is quicker to build. A pod keeps the credential in the cluster.
- **The forged-address gate.** The gate is step 1 of the order of the steps. The probe does not exist yet, and the pod
  manifest still drops no capability. No lead uses the service before step 1 ends. Suppose a guest can forge an address with both capabilities dropped. Then this record needs a second identity check, and the service stays off.
- **The writers of a lead that ends.** A writer ends by its own limit of 2 hours
  idle or 24 hours alive. This record does not say if the writers of an ended
  lead end with it.
- **A real lead in a guest.** The spike ran ten real writer sessions, with no
  `hc` and no `gh`
  ([the sizing of the ten sessions](https://github.com/corekraft/kore/issues/7335#issuecomment-7904948842)).
  It did not run a lead that holds many `screen` and `send` calls. The memory
  and the status of such a lead are not measured.
- **The hc transport.** The move from `exec` to a stream waits for the proof of
  hc in a guest with a real agent. The result with a stand-in agent is in
  [the hc result](https://github.com/corekraft/kore/issues/7335#issuecomment-7912267614).
- **A grant kind.** The steering grant is the `steers` set, not a kind of the
  interim list. Identity owns the list and may ask for a kind.
- **A file for a writer.** A message above the limit of the service needs
  another way to reach a writer. This record does not choose it.
- **The owner's view.** The decision on agent sandboxes gives the owner's Mac a
  sync of each held sandbox. It does not say if a lead and its writers show as
  one group.
