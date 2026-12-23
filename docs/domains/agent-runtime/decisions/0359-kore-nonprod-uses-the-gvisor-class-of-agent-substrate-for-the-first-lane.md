---
status: accepted
summary: kore-nonprod uses the gVisor class of Agent Substrate for one lane on one node, decrypts no egress traffic and keeps golden snapshots in one small store, and three gaps of Substrate v1.1.0 stay as accepted risks.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0359: kore-nonprod uses the gVisor class of Agent Substrate for the first lane

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).
  GitHub leaves its list of hosts.

## Context

The Substrate record is
[agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
It keeps the choice between the gVisor class and the microVM class open. The first sign-in of the owner needs one class.

One marked agent sandbox can hold that sign-in.
[The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)
permits it. Owner-main decided the points below on 2026-12-23.

A record of the Substrate signing keys is not on `main` yet. Its pull request is
[docs(agent-runtime): record the exception for the Substrate signing keys that a Job makes in kore-nonprod](https://github.com/corekraft/kore/pull/8542).
It says that the egress gateway never decrypts the traffic of the sign-in and
model hosts. This record goes further: the gateway decrypts no traffic.

## Decision

Use the gVisor class for kore-nonprod and the first lane. This record decides no
other environment and no other lane.

The reasons are:

- There is one lane and one node.
- The environment is nonprod only.
- A marked agent sandbox lives 7 days at most.
- No GitHub token and no secret of the secrets store is in the agent sandbox.
- The microVM class has no result at all.

A marked agent sandbox is an agent sandbox with the mark for sign-in. It does
hold one credential: the Claude sign-in of the owner. Its agent also reads text
from a public repository. So hostile text can reach an agent that holds the
sign-in.

One risk of the gVisor class stays. A gVisor escape reaches the node. So it also
reaches the other workloads and the Secrets of kore-nonprod.

### Conditions of the first sign-in

Each condition holds before the first sign-in. All of them must hold. They add
to the conditions and the output limits of the record that follows:

- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)

1. The agent sandbox runs as a non-root user. It has no privilege, no host path
   and no added capability. A spec or the rendered list shows each of these. The
   worker pod is not the agent sandbox. The worker pod keeps the rights that the
   Substrate record names.
2. The agent sandbox uses the default gVisor platform. It has no host network
   passthrough.
3. The pinned gVisor release has no known open escape on the day of the
   `platform up`. The request for that `platform up` says how the writer of the
   request checked this.
4. Service suspend is off for every agent sandbox on kore-nonprod. agent-runtime
   refuses the suspend call.
5. Of the callers outside Substrate, only agent-runtime and the Jobs of Kore for
   Substrate can call the Substrate API. Each Job has its own identity. The pod
   of agent-runtime never holds that identity and cannot get it. A network
   policy and the caller check of the API admit no other caller. A test shows
   that the API refuses another pod. A cluster administrator can still call the
   API.
6. The rules of the golden snapshot below are in place.
7. Admission refuses a pod that mounts `/var/lib/ate`, a directory above it or
   the directory of the data volume behind it. Only atelet and the worker pods
   can mount it. A test shows the refusal.
8. The first sign-in uses a new actor template with a new name. A person makes it
   directly before the sign-in. So the node holds no old copy of its golden
   snapshot.
9. A rehearsal run shows three things. The sandbox sees the public certificate
   of a Claude host. The gateway refuses a host that is not on the list. An
   `https` rule gives no connection. A test with a made-up value shows that the
   gateway cannot read the traffic.
10. Git holds the exact version of Claude Code and its checksum. A check
    compares the download with the checksum before the first run. A difference
    stops the start. The automatic update of Claude Code is off. No public image holds
    Claude Code.
11. Directly before the first sign-in, an identity that is not agent-runtime
    compares the actor template of the sandbox with git. A difference stops the
    sign-in.

### The traffic that leaves an agent sandbox

kore-nonprod decrypts no egress traffic. The reason: a gateway that decrypts
could hold the sign-in of the owner in memory or in a log. An allow list by host
name is enough for the first lane. agent-runtime does the GitHub work outside
the agent sandbox. So no part needs to add a credential to a request.

This changes the Substrate record for kore-nonprod. That record says that the
egress gateway adds a credential to a request. On kore-nonprod it adds none.

Substrate v1.1.0 can pass TLS on by host name, still encrypted.
`api/ateapi/v1/ateapi.proto` has the rule `tls_passthrough`, and the chain
`egress_passthrough` of `manifests/ate-install/atenet-egress.yaml` does not
decrypt it.

- Each egress policy holds only `tls_passthrough` rules with exact host names.
- A patch of Kore removes the chain that decrypts TLS from the egress gateway.
  So an `https` rule gives no connection.
- No actor template mounts the trust bundle of `egress-mitm-ca-pool`.
- The list holds the hosts of the sign-in, `claude.ai` and
  `platform.claude.com`, and the model host `api.anthropic.com`.
- It holds one package source, `downloads.claude.ai`, for the download of Claude
  Code. Each other tool is in the image.
- `github.com` is not on the list.

The gateway sees the host name and the port, and no content. So it does not stop
data that the sandbox sends to an allowed host. Each host on the list is a way
out, the package source also. For example, hostile text can tell the agent to
send data to `api.anthropic.com` with a foreign account.

Substrate does not hold this list against agent-runtime. To create an agent
sandbox, agent-runtime needs the role `editor` on its atespace. That role also
creates actor templates and writes each egress policy
(`cmd/ateapi/internal/authz/model.fga`). No role of Substrate v1.1.0 creates an
agent sandbox without these rights.

So the gateway holds a fixed list of hosts from git, by a patch of Kore. This
list is the upper limit. The egress policy of an agent sandbox can only make it
narrower. A test shows that a policy that opens another host is still refused. A
second test shows that agent-runtime cannot change the gateway, its
configuration or the network policies. The role `editor` of agent-runtime is on
one atespace only.

One part of the gap stays until the second lane: agent-runtime can make an actor
template. Owner-main accepts it. The reason: agent-runtime can already run a
command in each agent sandbox through the router. So a template gives it little
more. The fixed list keeps the way out closed.

Before the second lane, a filter in front of the Substrate API passes to
agent-runtime only the calls for agent sandboxes that it makes. No second lane starts before this filter is in place.

### The golden snapshot

This record permits a golden snapshot. Substrate makes it from the image before
any agent sandbox starts. Only Substrate makes it, and only Substrate can write
it. It holds no sign-in, no token and no lane data.

kore-nonprod has no object store. So the Substrate component brings one small
store, behind the flag of the component. The store leaves with Substrate.

- It holds golden snapshots only. It holds no actor snapshot, no backup, no
  archive, no log and no data of another product.
- It is SeaweedFS 4.58, the version that Kore already pins for the backup target
  of the VPS. Git pins its digest.
- It has one replica, a volume of a fixed size and a memory limit. The memory
  counts in the measured memory budget of the platform.
- A network policy admits only the Substrate parts that use the store and the
  digest Job, and only to the port of the S3 API. A test shows that an agent
  sandbox and another pod get no connection.
- It has no ingress, no node port and no console.
- It has no backup. After a loss of the volume, Substrate makes the golden
  snapshot again under a new template name, and the digest Job records its
  digest.

The store has two identities and no identity with all rights. The running parts
of Substrate use the first, which writes. The digest Job uses the second. It can
only read the golden tags of the one atespace, `atespaces/<atespace>/tags/*`. In
a path of the store, `*` also matches `/`, so the path names the atespace.

A Job that can only create a Secret makes their keys. This record gives no
exception to
[Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md)
for these keys. A separate record names that exception:

- [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](https://github.com/corekraft/kore/pull/8591)

That record is not on `main` yet. No install makes these keys before it is
there.

A local test of SeaweedFS 4.58 on 2026-12-23 examined the second identity. It
reads the golden tags of its atespace. It reads no actor snapshot and writes
nothing. The test did not run Substrate.

Each start of a marked agent sandbox checks the digest of the golden snapshot.
Substrate cannot do this, so Kore does it outside the code of Substrate:

- The digest Job records the digest of each golden snapshot object when Substrate
  makes the snapshot. It records each digest one time and never replaces it. A
  different value refuses the start and warns the owner.
- The Job writes the digests to a ConfigMap in the namespace of agent-runtime. A
  writer of the bucket cannot write that ConfigMap.
- The Job reads the objects with the second identity.
- Kore computes each digest from the bytes of the object. It never uses the ETag
  of the store.
- Kore compares the digests again directly before the first sign-in.
- Each start of a marked agent sandbox compares them again.
- A difference refuses the start and warns the owner with the cause. A digest or
  an object that is missing, or that Kore cannot read, does the same.

This check does not close the gap between the check and the read. A writer of
the bucket can change an object after the check and before Substrate reads it.

The parts that run keep one identity that can write. Owner-main asked for an
identity for them that can only read. The source of Substrate v1.1.0 shows that
these parts write the store when they make a golden snapshot:

- atelet uploads the snapshot (`cmd/atelet/main.go`,
  `uploadExternalCheckpoint`).
- ate-api-server copies it for the golden tag
  (`cmd/ateapi/internal/controlapi/workflow.go`, `CopySnapshot`).

No run tested such an identity with Substrate. A recorded run on the local
cluster tests it. The ticket of that run is
[feat(agent-runtime): a platform component installs a pinned Agent Substrate with a memory limit for each part, off](https://github.com/corekraft/kore/issues/8479). If Substrate works with it, a change to this record uses it.

### Three gaps of Substrate v1.1.0

Owner-main accepts these three risks, and also the gap between the check and the
read. The reason: a change of a snapshot needs the write identity of the store or
root on the node. No agent sandbox has either. One lane runs. The digest check
finds a change in the bucket. The time between the check and the read stays
open.

1. Substrate checks no digest of a snapshot at a start.
   `internal/objectstoreplugin/node.go` (`FetchSnapshot`) writes the files that
   it gets with no check. `cmd/atelet/sandbox_assets.go`
   (`sandboxAssetsRecord`) records the file names and no digest.
2. On an S3 store, Substrate does not limit a write to one actor.
   `cmd/objectstore-plugin/exchange.go` (`newExchangeService`) gives no
   credential exchange for S3. So each transfer uses the identity of the pod for
   the whole bucket.
3. atelet keeps a copy of the golden snapshot files on the node, under
   `/var/lib/ate` (`cmd/atelet/snapshotcache.go`). After the first download, a
   start reads this copy. So a check of the bucket does not show what the node
   restores.

The third gap gives no new access. Only root on the node, or a pod with that
host path, can change the files. atelet and each worker pod have that host path.
A gVisor escape reaches a worker pod, so it can change the files. The risk of the
gVisor class above already gives such an escape the node.

Look at the three gaps again before the second lane.

### When this choice ends

The test of the microVM class stays open. This choice ends at the review before a
second lane, or before untrusted work.

## Consequences

- This record permits no install, no flag and no `platform up`.
- The Substrate component gets one more part, the store of the golden snapshots.
- With the patch, no part needs the Secret `egress-mitm-ca-pool` to start.
- On kore-nonprod an agent sandbox is not a microVM. The glossary changes with
  the result of the test of the microVM class.
- The actor template of agent-runtime sets a user and a group that are not root
  for each container. Without them, the container runs as the user of its image.
