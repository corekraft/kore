---
status: accepted
summary: kore-nonprod uses the gVisor class of Agent Substrate for one lane on one node, decrypts no egress traffic and keeps golden snapshots in one small store, and three gaps of Substrate v1.1.0 stay as accepted risks.
date: 2026-12-23
last-verified: 2026-12-29
---

# ADR 0359: kore-nonprod uses the gVisor class of Agent Substrate for the first lane

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
  - The kore-nonprod gateway adds no credential, unlike [the Substrate adoption record](https://github.com/corekraft/kore/blob/main/docs/domains/agent-runtime/decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md), because agent-runtime does the GitHub work outside the agent sandbox, so no part adds a credential to a request.
- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)
  - This record keeps GitHub off the four-host list of the sign-in exception, because agent-runtime does the GitHub work outside the sandbox.

## Decision

Use the gVisor class for kore-nonprod and the first lane only. Owner-main decided this on 2026-12-23.

The reasons are:

- There is one lane and one node.
- The environment is nonprod only.
- A marked agent sandbox lives 7 days at most.
- No GitHub token and no secret of the secrets store is in the agent sandbox.
- The microVM class has no result at all.

One risk stays. A gVisor escape reaches the node, so it also reaches the other
workloads and the Secrets of kore-nonprod.

### Conditions of the first sign-in

All of these hold before the first sign-in, in addition to the conditions and output limits of [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).

1. The agent sandbox runs as a non-root user with no privilege, no host path and no added capability. A spec or the rendered list shows each of these. The worker pod has the rights that [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](https://github.com/corekraft/kore/blob/main/docs/domains/agent-runtime/decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md) names.
2. The agent sandbox uses the default gVisor platform with no host network passthrough.
3. The pinned gVisor release has no known open escape on the day of the `platform up`. The request for that `platform up` says how its writer checked this.
4. Service suspend is off for every agent sandbox on kore-nonprod, and agent-runtime refuses the suspend call.
5. Outside Substrate, only agent-runtime and the Kore Jobs for Substrate can call the Substrate API. Each Job has its own identity, and the agent-runtime pod never holds it and cannot get it. A network policy and the caller check admit no other caller, and a test shows the refusal of another pod. A cluster administrator can still call the API.
6. The rules of the golden snapshot below are in place.
7. Admission refuses a pod that mounts `/var/lib/ate`, a directory above it or the directory of the data volume behind it. Only atelet and the worker pods can mount it, and a test shows the refusal.
8. The first sign-in uses a new actor template with a new name that a person makes directly before the sign-in, so the node holds no old golden snapshot.
9. A rehearsal run shows that the sandbox sees the public certificate of a Claude host, that the gateway refuses a host that is not on the list, that an `https` rule gives no connection, and that a made-up value test shows that the gateway cannot read the traffic.
10. Git holds the exact version of Claude Code and its checksum. A check compares the download with the checksum before the first run, a difference stops the start, the automatic update is off, and no public image holds Claude Code.
11. Directly before the first sign-in, an identity that is not agent-runtime compares the actor template of the sandbox with git, and a difference stops the sign-in.

### Traffic, host list and the role `editor`

kore-nonprod decrypts no egress traffic, so no gateway holds the sign-in of the
owner in memory or in a log. agent-runtime does the GitHub work outside the agent
sandbox, so no part adds a credential to a request. The gateway sees the host name
and the port and no content, so it does not stop data that the sandbox sends to an
allowed host.

- Each egress policy holds only `tls_passthrough` rules with exact host names. A patch of Kore removes the chain that decrypts TLS, so an `https` rule gives no connection, and no actor template mounts the trust bundle of `egress-mitm-ca-pool`.
- The fixed host list from git holds `claude.ai`, `platform.claude.com`, `api.anthropic.com` and `downloads.claude.ai`. It holds no `github.com`.
- The gateway holds this list as an upper limit, and an egress policy can only make it narrower. A test shows that a policy that opens another host is refused.

Exception: one grant adds a credential at the gateway over plain HTTP, and its rule is not `tls_passthrough`.

See [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](https://github.com/corekraft/kore/blob/main/docs/domains/agent-runtime/decisions/0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md).

See [The egress gateway adds the grant Bearer header over plain HTTP to the grant host of one sandbox](https://github.com/corekraft/kore/blob/main/docs/domains/agent-runtime/decisions/0481-the-egress-gateway-adds-the-grant-bearer-header-over-plain-http-to-the-grant-host-of-one-sandbox.md).

Both records are on main, and they permit this on kore-nonprod behind the flag `agent-runtime-grants`, which is off.

To create an agent sandbox, agent-runtime needs the role `editor` on its atespace. That role also creates actor templates and writes each egress policy (`cmd/ateapi/internal/authz/model.fga`), and no role of Substrate v1.1.0 creates an agent sandbox without these rights. The role `editor` of agent-runtime is on one atespace only. A second test shows that agent-runtime cannot change the gateway, its configuration or the network policies.

Owner-main accepts that agent-runtime can make an actor template until the second lane, because it can already run a command in each agent sandbox through the router and the fixed list keeps the way out closed. Before the second lane, a filter in front of the Substrate API passes to agent-runtime only the calls for agent sandboxes that it makes.

### The golden snapshot

Substrate makes the golden snapshot from the image before any agent sandbox
starts, and only Substrate writes it. It holds no sign-in, no token and no lane
data.

kore-nonprod has no object store, so the Substrate component brings one small
store behind its flag, and the store leaves with Substrate.

- It holds golden snapshots only, and no actor snapshot, backup, archive, log or data of another product.
- It is SeaweedFS 4.58 with a digest that git pins, one replica, a fixed volume size and a memory limit that counts in the measured memory budget.
- A network policy admits only the Substrate parts that use the store and the digest Job, only to the port of the S3 API. A test shows that an agent sandbox and another pod get no connection.
- It has no ingress, no node port, no console and no backup. After a loss of the volume, Substrate makes the golden snapshot again under a new template name.

The store has two identities and no identity with all rights. The running parts
of Substrate use the first, which writes. The digest Job uses the second, which
reads only the golden tags of the one atespace, `atespaces/<atespace>/tags/*`.

Each start of a marked agent sandbox checks the digest of the golden snapshot.
Substrate cannot do this, so Kore does it outside the code of Substrate:

- The digest Job records each digest one time and never replaces it, and writes the digests to a ConfigMap in the namespace of agent-runtime that a writer of the bucket cannot write.
- The Job reads the objects with the second identity. Kore computes each digest from the bytes of the object and never from the ETag of the store.
- Kore compares the digests again directly before the first sign-in and at each start of a marked agent sandbox. A difference, a missing object or an unreadable object refuses the start and warns the owner with the cause.

A writer of the bucket can change an object after the check and before Substrate
reads it, and this check does not close that gap.

### Three gaps of Substrate v1.1.0

Owner-main accepts these three risks, and also the gap between the check and the
read. A change of a snapshot needs the write identity of the store or root on the
node, and no agent sandbox has either. One lane runs, the digest check finds a
change in the bucket, and the time between the check and the read stays open.

1. Substrate checks no digest of a snapshot at a start. `internal/objectstoreplugin/node.go` (`FetchSnapshot`) writes its files with no check, and `cmd/atelet/sandbox_assets.go` (`sandboxAssetsRecord`) records no digest.
2. On an S3 store, Substrate does not limit a write to one actor. `cmd/objectstore-plugin/exchange.go` (`newExchangeService`) gives no credential exchange for S3, so each transfer uses the identity of the pod for the whole bucket.
3. atelet keeps a copy of the golden snapshot files on the node under `/var/lib/ate` (`cmd/atelet/snapshotcache.go`), and a start reads this copy after the first download. So a check of the bucket does not show what the node restores. Only root on the node or a pod with that host path can change the files, and a gVisor escape already gives the node to that escape.

Look at the three gaps again before the second lane. This choice ends at the
review before a second lane, or before untrusted work, and the test of the microVM
class stays open.

## Consequences

- This record permits no install, no flag and no `platform up`.
- The Substrate component gets one more part, the store of the golden snapshots.
- With the patch, no part needs the Secret `egress-mitm-ca-pool` to start.
- On kore-nonprod an agent sandbox is not a microVM. The glossary changes with the result of the test of the microVM class.
- The actor template of agent-runtime sets a user and a group that are not root for each container. Without them, the container runs as the user of its image.
