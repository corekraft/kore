---
status: accepted
summary: The owner decided on 2026-12-22 to adopt Agent Substrate in place of the Kata setup that Kore builds: Substrate runs, suspends and resumes each agent sandbox, agent-runtime stays the one API with one adapter behind its cluster port, and the choice between the gVisor class and the microVM class stays open until a named test.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0335: agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [Agents run in throwaway Kata Containers agent sandboxes](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
- [The agent sandbox runs on Kata Cloud Hypervisor](0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md)

## Context

Kore built its own agent runtime on Kata Containers: the node role, the
RuntimeClass, the pods, the warm pool and the lifecycle. The owner asked why
agent-runtime is not only an API that manages
[Agent Substrate](https://github.com/agent-substrate/substrate). Substrate
already gives warm workers, suspend and resume, and a gateway that adds a
credential outside the sandbox. With it, Kore does not have to build and operate
these parts itself.

The earlier record did not adopt Substrate for two reasons: Substrate does not use
Kata Containers, and it has no terminal path for Herdr. The owner now accepts an
agent sandbox without Kata. The Cloud Hypervisor microVM class of Substrate stays
a possible choice.

The terminal path is still a requirement: hc runs in the agent
image, and Kore must give the path to it. A test sent lines to a shell and read
them through suspend and resume. A later trial proved an interactive attach. See
"The route for commands and the terminal".

In Substrate, an actor is the resource that is one agent sandbox. An actor
template is the image and settings that an actor starts from.

A trial of 2026-12-22 ran Agent Substrate v1.1.0 with its gVisor class. The
scratch kind cluster on one machine had 1 control plane and 2 worker nodes. They
had 12 GiB and 8 CPUs in total.

- An agent sandbox ran a shell command, suspended, and resumed on the other kind node.
  It did this 5 of 5 times. Its file, its value in memory and its process stayed.
- Medians of 5: start 0.88 s. Suspend: 0.52 s to the node, 0.77 s to the object
  store. Resume: 0.59 s on the same node, 0.65 s on the other node. A snapshot
  had about 430 KiB.
- With 512 MiB held, 3 runs: suspend to the store 4.3 s, resume on the other node
  2.8 s, snapshot 512 MiB.
- The idle control plane used 977 MiB, 320 MiB of it the object store.
- The agent-runtime API, with one new adapter on a branch, started, listed,
  suspended, resumed and stopped real agent sandboxes and ran commands in them. An actor
  template made from the Kore agent image with hc in it ran the same way.

The owner then decided on 2026-12-22: "Yes, we should adopt agent substrate".

## Decision

- Adopt Agent Substrate in place of the Kata setup that Kore builds. Substrate
  gives the agent sandbox, its workers, its warm state, and suspend and resume.
- Suspend is off, because it writes the memory of an agent sandbox to a
  snapshot. agent-runtime refuses each suspend while the setting
  `agent-runtime.suspend-enabled` is false. No environment sets it. A second
  record keeps suspend off for a marked agent sandbox:

  - [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).
- agent-runtime stays the one API. It keeps the callers, the shape, the quota,
  the expiry, the archive and the links to telemetry and transcript. One adapter
  behind the cluster port calls Substrate.
- No token enters an agent sandbox. The egress gateway of Substrate adds a
  credential to a request outside the agent sandbox. A Kore credential provider
  decides which agent sandbox gets which value, from the identity and the grants
  of the worker.
- There is no second injection path. The platform sets which host gets each
  credential, and the caller of a start cannot set it. No proof of this path
  exists yet.
- This decision permits no install in nonprod or prod, no new credential, no
  published image and no spending. Each of these stays on the ask-first list.

### Open: the gVisor class or the microVM class

The trial used the gVisor class, a kernel in user space and not a microVM. The
microVM class did not run, because the cluster script of the release changes the
mode of `/dev/kvm` of the machine.

The test that decides it: run the microVM class in a scratch cluster. Do not
change the mode of `/dev/kvm`. Then make the same measurements as for gVisor. The
class passes if it starts an agent sandbox, suspends it, and resumes it on another worker
with its file and its memory. The owner then decides with the start, suspend and resume times
and the memory of each sandbox of both classes.

The glossary calls an agent sandbox a microVM. With the gVisor class it is not
one. The glossary changes with the result of this test.

### The earlier records

- [Agents run in throwaway Kata Containers agent sandboxes](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md):
  this record replaces the row "Build or adopt" and the warm pool of Agent
  Sandbox. These stay: the API, the suborg as owner and the quota. The end of a sandbox,
  what survives it and no token in the sandbox also stay. hc in each sandbox
  stays a requirement. Trials proved send, read and an interactive attach through
  hc on Substrate.
- [kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod](../../host-node/decisions/0317-kore-agent-runner-becomes-the-tainted-agent-sandbox-node-of-kore-nonprod.md):
  no change by this record. The plan for nonprod decides where the workers run.
  The join of a node stays on the ask-first list.
- [The spike chose the token path and sized the Kata agent sandbox](0326-the-spike-on-kore-agent-runner-chose-the-token-path-and-sized-the-kata-agent-sandbox.md):
  the egress gateway replaces the proxy pod after its proof. The sizes and the
  measurements of the Kata guest stay as findings and set no number now.
- [The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md):
  this record replaces the runtime choice. The requested shape, the identity and
  grants of each worker, and no Docker and no k3s inside stay.
- [A start with no size gets 4 vCPU and 4 GiB](0334-a-start-with-no-size-gets-4-vcpu-and-4-gib-and-each-agent-sandbox-gets-1224mi-of-overhead.md):
  the default shape of the API stays. The RuntimeClass overhead and the count of
  sandboxes on the node fall away, because they are Kata measurements.

## The route for commands and the terminal

The router of Substrate with the SPIFFE ID of agent-runtime is the one route for
commands and for the terminal.

- A small relay in the agent image listens in the agent sandbox. It only forwards
  to the hc server in the agent sandbox, because hc has no network listener.
- agent-runtime needs no `pods/exec` and no Role. This route replaces the trial
  method that ran a command with `pods/exec` into the worker pod. That right is
  close to root on the node.
- The router has one list of allowed SPIFFE IDs for all actors. It holds only the
  ID of agent-runtime. So agent-runtime checks the caller: only the holder of an
  agent sandbox without the mark runs a command in it or opens its terminal. For
  the terminal of a marked agent sandbox, see
  [One named person opens the terminal of a marked agent sandbox](0403-one-named-person-opens-the-terminal-of-a-marked-agent-sandbox.md).
  Add no second caller to that list, and make no second atespace, until the
  router limits a caller to its atespace.

A trial of 2026-12-22 showed this route. The router admitted the ID of
agent-runtime and refused another ServiceAccount and `kubectl ate proxy actor`.
An interactive attach kept the same shell through suspend and resume. A terminal
stayed open for 396 seconds. A second actor with no egress policy, and a pod that
went direct to the worker, got no connection.

The limits of this route:

- The relay gives a shell. A change of the router list opens it. A new install of
  Substrate sets the list back to the ID of its own client.
- A person or a service that can change the router, or can create pods or
  PodCertificateRequests in the namespace of agent-runtime, gets that identity.
- A cluster administrator still reaches each agent sandbox.
- No test showed the reach between actors with an egress policy.
- The trial had one fixed local caller. The route for commands has a test that
  refuses a caller who is not the holder. The route for the terminal is in
  agent-runtime, and a test refuses a caller who is not the holder.

## The flag for the adapter

The flag `agent-runtime.substrate` selects the adapter. agent-runtime reads it one
time, when the service starts. So the choice applies to all users of an
environment at the same time. A change during operation would leave agent
sandboxes behind in the other adapter.

A switch at a start of the service does the same. The new adapter does not list,
stop or expire the agent sandboxes of the other one. So switch the flag only when
no agent sandbox runs in the adapter that the switch leaves.

The service starts agent sandboxes only on Substrate. With the flag off, the
service starts no agent sandbox for a caller or for the warm pool, and the expiry
sweep does not run. The service does not start when the flag
`agent-runtime.sandbox-api` reads on at start for the subject `cluster`. The
reason is that the pod adapter is not the isolation that this record selects, and
no environment has run it.

## The store of the records

Substrate keeps no data of Kore with an actor. So agent-runtime keeps one JSON
file for each agent sandbox in the directory `agent-runtime.substrate.records`,
on a volume that stays when the service stops. A record holds no token. A
database or a Kubernetes object needs one more thing to run or one more right.
The limit: only one instance of the service can use the directory.

A record file that the service cannot read stops no end of another agent
sandbox. The service tells the owner of that file.

## The mark for sign-in

A suspend writes the memory of an agent sandbox to a snapshot. A snapshot of a
signed-in agent sandbox holds the sign-in of the owner. So a start can set a mark
for sign-in, before the sign-in. No call removes the mark. The service refuses to
suspend a marked agent sandbox. The adapter makes no golden snapshot from it.

A repeat of a start cannot change the mark: the service refuses it. A start that
waits has no record, so the service keeps its mark in memory. A restart loses
that memory.

A start with `signIn` true asks for no worker identity, so that agent sandbox
gets no outbound credential. The sandbox holds the sign-in of the owner, so it
gets no other credential. One exception: [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md).

No agent client runs a command in a marked agent sandbox or opens its terminal.
The sessions on one host share one agent client. So without this rule, each
session can read the sign-in. The rule refines
[The route for commands and the terminal](#the-route-for-commands-and-the-terminal):
the holder of a marked agent sandbox gets a refusal too. The record
[One named person opens the terminal of a marked agent sandbox](0403-one-named-person-opens-the-terminal-of-a-marked-agent-sandbox.md)
gives the one right to that terminal.

A marked agent sandbox needs the adapter for Substrate, because only that
adapter keeps records through a restart. So without it the service refuses the
start of a marked agent sandbox.

The sweep deletes a marked agent sandbox that Substrate suspends or has
suspended. It does this at its next sweep, at most 60 seconds later, with no
archive, because the copy of its memory must go. This is an exception to the rule
Archive first, and the sweep logs an alarm.

The sweep also deletes a marked agent sandbox that crashed. Its files are
already gone, so there is nothing to archive. A marked agent sandbox that has no
actor also ends with no new archive.

No sign-out can run in an agent sandbox that Substrate suspended or that crashed.
So the owner must end the session.

These ends refine
[The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md#when-a-marked-agent-sandbox-ends).
That record names the same ends.

In both cases the owner gets a notice. It says that the service deletes the
agent sandbox with no archive, and that the owner must end the session. The work
that the agent sandbox did not send is lost. The service starts no new one by
itself, and a person decides. An agent sandbox with no mark keeps the rule
Archive first with no exception.

A start that did not finish gets no notice from these ends only when the service
knows that nobody signed in there. If the service saw a sign-in there, or
cannot tell, the owner gets the notice. The service runs no
command in such an agent sandbox, so nobody can sign in to it. The sweep removes
it if the actor does not exist, or if Substrate reports the actor as suspended or
crashed. It deletes the actor, the record and the worker identity.

No check for a sign-in can run there, so the service counts it as a sign-in. It
refuses a repeat of the start, and the owner starts a new agent sandbox with a
new `Idempotency-Key`.

The alarm and the delete are in the service, and no monitoring tool is in their
path. The sweep reads the state one time for each run, so it does not see a
suspend and a resume between two runs. Until the sweep deletes such a sandbox,
the service refuses a command or a resume of it.

One route gives the owner notices of a suborg to each caller of that suborg, with
no grant. This is an exception to a rule of
[Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md).
The rule is "No other agent sees an agent sandbox".
The reason is that a notice can tell the owner to end a sign-in, and its reader
holds no agent sandbox. The reader is the script of
[a script gives each new notice of a marked agent sandbox to the owner](https://github.com/corekraft/kore/pull/8681).

The answer names each marked agent sandbox, owner notice and ended marked one of
the suborg. It holds ids, states, times and the fixed texts of the service. It
gives no right in an agent sandbox.

## The end of a marked agent sandbox

The 2 hour idle end ends the sign-in of the owner in one night with no work. So a
marked agent sandbox has its own end rules. This refines the end of an agent
sandbox in
[Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md).
All other agent sandboxes keep 2 hours idle and 24 hours alive.
The rules are in
[`The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox`](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md#when-a-marked-agent-sandbox-ends).

- A marked agent sandbox ends after 24 hours with no work.
- It ends 7 days after its start.
- With no sign-in, it ends 24 hours after its start.

The service does not see a model call yet. So it counts a command and an opening of
a terminal as work. An opening counts from its start, also when the terminal then
does not open. Typing in a terminal does not count. No agent client runs a command
in a marked agent sandbox, so there only an opening of its terminal is work.
This refines the first end rule of that record, which also counts a model call.

A worker identity ends at most 24 hours after the service asks for it. The record
[A worker identity is a grants record that ends with its sandbox](../../identity/decisions/0333-a-worker-identity-is-a-grants-record-that-ends-with-its-sandbox.md)
describes that identity.
A marked agent sandbox can live longer.
[A live agent sandbox gets a new worker identity before the old one ends](https://github.com/corekraft/kore/issues/8593)
closes that gap. A shape with `timeLimitHours` 24 does not shorten these rules.
On Substrate, the service refuses a start with a shape.

Each end of an agent sandbox that can still run signs out before the delete. A
sign-out that fails does not stop the delete, because the delete removes the disk
that holds the sign-in. The service tells the owner to end the session in the
account settings.

Each end of a marked agent sandbox tells the owner that the service deletes or
deleted it, why, and to end the session. The one exception is the start above
with no sign-in.

A restart must lose no notice. So the service keeps each notice and each ended
marked agent sandbox in the file `history/history.json` of the directory for the
records. The record file of an agent sandbox keeps the archive of its warning.

The service writes each end there before the delete. So a stop between the
delete and the notice loses nothing, and the next sweep finishes that end. The
file also keeps the key of each ended marked start, so a late repeat of it makes
no new sandbox. An ended start with no mark leaves no key.

A save that fails stops no end, because the end removes the sign-in. The log then
says how to repair the directory. A history file that does not parse moves aside.
Then no marked sandbox starts until a person repairs or deletes that file.

With no confirmed archive, a marked agent sandbox takes no work. The service
tries the archive again, and also a sign-out that failed. The archive also starts
2 hours before the end at 7 days.

The rule Archive first has three exceptions. At 7 days the service deletes a marked
agent sandbox also with no confirmed archive, and tells the owner. The reason is
that a sign-in must not live longer than 7 days.

The other exception is a
marked agent sandbox that Substrate suspends or has suspended, as the section on
the mark for sign-in says. The third applies while the service has no archive adapter.
[While the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts](0375-while-the-service-has-no-archive-adapter-a-marked-agent-sandbox-ends-with-no-archive-and-no-unmarked-one-starts.md)
gives it. In that state, no agent sandbox with no mark starts.

The notices go out through the port `OwnerNotice`, and the list shows them.

## Consequences

- Worker pods run as uid 0. They are not privileged. They have no seccomp
  profile, no AppArmor profile and a host path. Their capabilities are SYS_ADMIN,
  NET_ADMIN, NET_RAW, SETUID, SETGID, SETFCAP, DAC_OVERRIDE, FOWNER, CHOWN and
  IPC_LOCK. This is a high right on each node that runs workers.
- The control plane and the object store are two new things to run, back up and
  upgrade.
- A snapshot holds the memory of an agent. Treat it as secret data. A later record
  must say where Kore stores it, who reads it and when Kore deletes it.
- A resume on another machine needs compatible CPU features and runtime version.
  The trial moved a sandbox between two kind nodes on one machine, not between
  two machines.
- Substrate has no idle timeout and no quota for a suborg that we found, so
  agent-runtime keeps both.
- Commands and the terminal go to the agent sandbox through the router of
  Substrate. [The route for commands and the terminal](#the-route-for-commands-and-the-terminal)
  gives the rule and its limits.
- A process that a command starts in the worker pod stops at suspend. The main
  process of the agent image starts the hc server, so a terminal stays.
- The first trial called Substrate as one shared service account. A later trial
  gave agent-runtime its own ServiceAccount and the role `editor` on one
  atespace. The authorization of the Substrate API for nonprod needs a design.
- A shape maps to an actor template and a worker pool. A limit per container does
  not apply on gVisor. PostgreSQL beside the agent, and default-deny networking
  for each agent sandbox, are not tested.
- Later pull requests remove the merged Kata code: the RuntimeClass component,
  the node role and parts of the workload chart. No environment runs this code.
