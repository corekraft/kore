---
status: accepted
summary: Kore installs Agent Substrate from unchanged copies of the upstream files of one pinned commit, and each change of Kore stays apart from the copy with its reason.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0368: Kore installs Agent Substrate from unchanged copies of its upstream files

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
- [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)

## Context

Agent Substrate v1.1.0 ships no Helm chart. Its setup program builds the images
from source and applies the manifests. Kore installs each component from a
release.

A person must also see each change that Kore makes to a file of another project.
Owner-main set the conditions for the copies on 2026-12-23. They are in the
ticket [feat(agent-runtime): a platform component installs a pinned Agent Substrate with a memory limit for each part, off](https://github.com/corekraft/kore/issues/8479).

## Decision

1. Each local chart holds its upstream files in an `upstream/` folder, with no
   change. `upstream.json` names the tag, the commit and the checksum of each
   file. The licence is beside the files.
2. A template of the chart reads the copy and renders what Kore needs.
3. Each change of Kore is in `patches/` or `templates/`, beside the copy. The
   `NOTICE` file gives the reason for each change.
4. A spec checks each checksum with no network. The task
   `substrate-upstream-compare` compares each copy with the pinned commit.
5. Values of the chart hold each vendor choice, such as the store of the gVisor
   binaries. An environment sets such a value with a values file of the
   component. No environment sets the store now.
6. The chart puts the protection finalizer on the sandbox configuration. Thus
   `ate-controller` needs no write of that object.
7. The admission rules of Kore for Agent Substrate refuse from their first
   activation. They have no stage that only reports. This is an exception to
   [A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md).
   Owner-main accepts the narrow roles only while admission refuses each other
   pod. A rule that only reports leaves that gap open.

   A run on a local
   cluster must first show that the rules admit the worker pod. Only then can an
   environment turn the component on.

8. `ate-controller` and `atelet` get no write for the whole cluster. Their
   writes are in Roles of the namespace `agent-sandbox-workers`, one verb for
   each call of the code. Thus each worker pool is in that namespace, and the
   admission rules and the network policies close it. The upstream role could
   change each Deployment, ServiceAccount and NetworkPolicy of the cluster.
9. Kore makes four network policies of upstream narrower. `ate-api-server` keeps
   its first upstream source. It admits the pods of `agent-runtime` in place of
   each labelled namespace. It admits the pods of the setup Job only while the
   bootstrap list names that Job. The Job makes the atespace, the access policy
   and the actor template, so it needs the API. `atenet-router` admits only the
   pods of `agent-runtime`, in place of each source.

   `atenet-egress` admits only the worker pods of `agent-sandbox-workers`, in
   place of those of each namespace. `ate-system-observability` does not select
   the egress gateway. A new policy limits where the egress gateway connects.
10. The golden snapshots are in a store in the cluster: SeaweedFS, with one
    replica. No cloud store and no cost start with it. Its claim has the class
    `kore-standard`, and no backup covers it, because a golden build makes the
    snapshots again.

    The network policy of the store admits `ate-api-server` and `atelet`. It
    also admits, by its own label, the Job that records the digests of the
    golden snapshots and compares the store with them.

    The store mounts one of two identities files of one Secret. The writer has
    a write right only while `store.substrateWrites` is true, for one golden
    build. No part of Agent Substrate refuses a suspend, and actor snapshots
    are off. Thus at each other time no identity can write.

    This refines the exception for the object store keys. Before the Job makes
    the keys, that exception must name both files and the rights of each file.

    Each port of the store listens only on loopback, and a forwarder lets only
    the S3 port out. If a later SeaweedFS can bind or switch off its S3 gRPC
    port, the forwarder goes.
11. The egress gateway opens no TLS traffic and adds no credential. It passes a
    connection on only for a name in `egress.hosts`, on port 443, over IPv4. It
    refuses each private, loopback and link-local address that a name resolves
    to. No identity holds the role that mints actor tokens and certificates.

    Reason: a sandbox reaches only the hosts of a list in git, and no part of
    Kore reads its traffic. The gateway never opens the traffic of the sign-in
    and of the model, as this record says:

    - [The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)

    This refines the credential path of the record below. That path has the
    gateway add a credential outside the sandbox. The gateway of this install
    cannot do that. A credential at the gateway needs a new record.

    - [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)

    The one credential inside a sandbox stays the one of this record:

    - [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)

12. A Job of Kore keeps a record of the golden snapshots. Each agent sandbox
    starts from such a snapshot. No part of Agent Substrate compares it with an
    older digest. The record is one ConfigMap,
    `golden-snapshot-digests`. It holds the size and SHA-256 of each object and
    of the file that the object unpacks to. So a person can compare the store,
    and also the copy on a node.

    The `record` mode adds a snapshot and never changes an entry. The `verify`
    mode fails on each difference.

    A person starts each run from a suspended
    CronJob. `record` runs directly after the golden build, while the writes
    are open. `verify` runs after the writes close. When `verify` does not
    pass, no sandbox starts. A run by the service is a
    condition before a second agent sandbox, because it needs the reader key
    beside `agent-runtime`.

The certificate signer chart came first. It edits one template, and its
`NOTICE` lists the edits.

## Alternatives

- Run the upstream setup program. It builds images on the host, and no release
  holds the result.
- Write new manifests for Kore. Nobody can compare them with a new upstream
  release.
- Edit the copies. A checksum cannot then prove a copy, and a reader cannot see
  the changes.

## Consequences

- A new upstream release replaces the copies and their checksums. A person then
  reads each difference.
- A change of Kore that no longer fits the new files makes a spec fail.
- To remove the component, a person removes the finalizer with one command.
- The egress gateway trusts the server name of the TLS hello. It can reach
  another site behind the same address of a provider.
- Whatever a policy says, the gateway dials only IPv4. It dials no address of
  its node, the local link, a metadata service or a private network. The nodes,
  pods and services of the cluster have private addresses.
- The gateway reads the address of its node from the pod status. An environment
  gives each other address of a node in `egress.nodeRanges`.
- The gateway starts only when the address of its node is an IPv4 address.
- A listed host is still a way out for data. The list limits where a sandbox
  sends data, not what it sends.
- `atunnel` keeps the old policy of an actor while `atelet` does not answer. To
  take a host away from a sandbox, change the list of the gateway or delete the
  sandbox.
- The router and the gateway run Envoy v1.40.0. The releases 1.40.1 and 1.40.2
  only remove compromised root certificates. They change nothing here: the
  gateway passes the traffic on and verifies no public certificate, and the
  router verifies only certificates of the cluster.
