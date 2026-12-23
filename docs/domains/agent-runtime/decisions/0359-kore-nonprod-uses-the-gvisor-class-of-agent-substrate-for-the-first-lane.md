---
status: accepted
summary: kore-nonprod uses the gVisor class of Agent Substrate for one lane on one node and decrypts no egress traffic, the first sign-in there has nine conditions, and three gaps of Substrate v1.1.0 stay as accepted risks.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0359: kore-nonprod uses the gVisor class of Agent Substrate for the first lane

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
- [docs(agent-runtime): record the exception for the Substrate signing keys that a Job makes in kore-nonprod](https://github.com/corekraft/kore/pull/8542).
  Its record says what the egress gateway can decrypt.
- [docs(agent-runtime): record the one exception for the owner's Claude sign-in inside an agent sandbox](https://github.com/corekraft/kore/pull/8498).
  GitHub leaves its list of hosts.

## Context

The Substrate record is
[agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
It keeps the choice between the gVisor class and the microVM class open. The first sign-in of the owner needs one class.

The second pull request above holds the record that permits that sign-in in one
marked agent sandbox. That record is not on `main` yet. Owner-main decided the points below on 2026-12-23.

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

Each condition holds before the first sign-in. These conditions add to the
conditions and the output limits of the sign-in exception. All of them must hold.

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
5. Of the callers outside Substrate, only agent-runtime can call the Substrate
   API. A network policy and the caller check of the API make sure of this. A
   test shows that the API refuses another pod. A cluster administrator can
   still call the API.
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

### The traffic that leaves an agent sandbox

kore-nonprod decrypts no egress traffic. Substrate v1.1.0 can pass TLS on by host name,
still encrypted. `api/ateapi/v1/ateapi.proto` has the rule `tls_passthrough`,
and the chain `egress_passthrough` of `manifests/ate-install/atenet-egress.yaml`
does not decrypt it.

- Each egress policy holds only `tls_passthrough` rules with exact host names.
- A patch of Kore removes the chain that decrypts TLS from the egress gateway.
  So an `https` rule gives no connection.
- No actor template mounts the trust bundle of `egress-mitm-ca-pool`.
- The list holds the hosts of the sign-in, `claude.ai` and
  `platform.claude.com`, and the model host `api.anthropic.com`.
- It holds one package source, `downloads.claude.ai`, for the download of Claude
  Code. Each other tool is in the image.
- `github.com` is not on the list. agent-runtime does the GitHub work.

The gateway sees the host name and the port, and no content. So it does not stop
data that the sandbox sends to an allowed host. Each host on the list is a way
out, the package source also. For example, hostile text can tell the agent to
send data to `api.anthropic.com` with a foreign account.

### The golden snapshot

This record permits a golden snapshot. Substrate makes it from the image before
any agent sandbox starts. Only the platform part makes it, and only that part can
write it. It holds no sign-in, no token and no lane data.

The store is the object store that kore-nonprod already has. Kore adds no new
store. The only object store that
`infra/environments/nonprod/environment.yaml` names is the off-host S3 target of
the backups (`backup.target`). The request for the `platform up` names the store
and the bucket.

Substrate has its own bucket and its own identity there. Only the platform part
holds that identity. This record gives no exception for the keys of that
identity or of the identity of the digest Job. So the keys come from the secrets
store, or a recorded exception of owner-main names them before the first
install.

Each start of a marked agent sandbox checks the digest of the golden snapshot.
Substrate cannot do this, so Kore does it outside the code of Substrate:

- A Job of Kore records the digest of each golden snapshot object when Substrate
  makes the snapshot. It records each digest one time and never replaces it. A
  different value refuses the start and warns the owner.
- The Job writes the digests to a ConfigMap in the namespace of agent-runtime. A
  writer of the bucket cannot write that ConfigMap.
- The Job reads the objects with a second identity that can only read
  `atespaces/*/tags/*`.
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

No run tested an identity that can only read. The recorded run on the local
cluster of the ticket below tests it. If Substrate works with it, a change to this
record uses it. The ticket is
[feat(agent-runtime): a platform component installs a pinned Agent Substrate with a memory limit for each part, off](https://github.com/corekraft/kore/issues/8479).

### Three gaps of Substrate v1.1.0

Owner-main accepts these three risks, and also the gap between the check and the
read. The reason: each gap is in the code of Substrate, and Kore does not change
that code. One lane runs on one node, and no agent sandbox holds an identity of
the store.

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

The microVM test stays open. This choice ends at the review before a second
lane, or before untrusted work.

## Consequences

- This record permits no install, no flag and no `platform up`.
- On kore-nonprod the egress gateway adds no credential to a request. This
  changes the record of Agent Substrate for kore-nonprod.
- With the patch, no part needs the Secret `egress-mitm-ca-pool` to start.
- On kore-nonprod an agent sandbox is not a microVM. The glossary changes with
  the result of the microVM test.
- The actor template of agent-runtime sets a user and a group that are not root
  for each container. Without them, the container runs as the user of its image.
