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
9. Kore makes three network policies of upstream narrower. `ate-api-server` keeps
   its first upstream source. It admits the pods of `agent-runtime` in place of
   each labelled namespace. It admits the pods of the setup Job only while the
   bootstrap list names that Job. The Job makes the atespace, the access policy
   and the actor template, so it needs the API. `atenet-router` admits only the
   pods of `agent-runtime`, in place of each source.

   `atenet-egress` admits only the worker pods of `agent-sandbox-workers`, in
   place of those of each namespace. A new policy limits where the egress gateway
   connects.

   Kore installs no `ate-system-observability` of upstream, because each ingress
   rule of Kore names its sources. The metrics and health ports then admit only
   the probes of the node.

   Kore adds a policy for the namespace of the certificate signer. No pod
   connects to a pod of that namespace. Its pods connect to the cluster DNS, and to port 6443 to any address. That is not
   only the API server: Kore keeps no address of a node in git. An environment
   that names the address in `apiServer.cidrs` narrows the rule.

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

11. The database of Agent Substrate is the PostgreSQL of the upstream manifest,
    with one replica. Its claim of 10 GiB has the class `kore-standard`, and no
    backup covers it. The database holds the atespaces, the actor templates, the
    actors, the golden tags and the access policies.

    This is an exception to
    [Data outlives its workload](../../../principles/safety/data-outlives-its-workload.md).
    Thus Kore keeps no fact only in this database. The exception ends before
    actor snapshots are on, or before a second product uses the database.

    The golden tags are in this database. After its loss, the golden snapshots in
    the store are orphans. So rebuild the store and the database together.

    On a cluster that holds a signed-in agent sandbox or stored data, the
    rebuild needs a recorded yes before it starts, from the one whom
    [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md)
    names for destruction of data. The holder of each signed-in agent sandbox is
    told first, because the rebuild ends the sign-in. An agent or a person then
    runs it, with the access that the environment gives, and a second one checks
    that no actor state is left. On a throwaway local cluster no yes is needed.

    In the commands, `<environment>` is the environment of the cluster, and
    `<context>` is its `kubeContext` in
    `infra/environments/<environment>/environment.yaml`. Run each node command
    as root on each node of `kubectl --context <context> get nodes`. On the local
    cluster, run it as `docker exec <node> <command>`.

    1. Delete each worker pod and the actor state.

       First see that no marked agent sandbox runs. No command here shows the
       mark, so treat each agent sandbox as a marked one. Run
       `ls -A /var/lib/ate/actors` on each node. If a list is not empty, an agent
       sandbox can run there, and the rebuild needs the yes above.

       Then delete the worker pools:
       `kubectl --context <context> delete workerpools.ate.dev --all --all-namespaces`.
       Make sure that
       `kubectl --context <context> get pods --all-namespaces -l ate.dev/worker-pool`
       shows no pod.

       Then run this on each node:
       `find /var/lib/ate/actors /var/lib/ate/snapshots -xdev -mindepth 1 -delete`.
       The second one runs `ls -A /var/lib/ate/actors /var/lib/ate/snapshots` on
       each node and checks that each list is empty.

    2. In `infra/environments/<environment>/values/platform-substrate.yaml`, set
       `store.substrateWrites` to `true`, and set `apiServer.bootstrapOwners` to
       `[system:serviceaccount:agent-runtime-substrate-setup:substrate-setup]`.
       That is the setup account of this rebuild. List that file under
       `componentValues` for `kore-agent-substrate` in the `environment.yaml` of
       the environment.
    3. Delete the database and the store with their data:
       `kubectl --context <context> --namespace ate-system delete statefulset postgres ate-golden-store --ignore-not-found`
       and then
       `kubectl --context <context> --namespace ate-system delete persistentvolumeclaim data-postgres-0 data-ate-golden-store-0 --ignore-not-found`.
    4. Run `kore platform up --env <environment>`. It makes an empty database and
       an empty store. The start of the database makes the roles and the schema.
    5. Act as the setup account. Without `--token-file`, `kubectl ate` acts as a
       shared fallback account, which has no right here. Make the account, then
       a token for one hour. `<token-file>` is a new file outside git that only
       you can read. If the namespace or the account is there already, skip its
       command.

       `kubectl --context <context> create namespace agent-runtime-substrate-setup`

       `kubectl --context <context> --namespace agent-runtime-substrate-setup create serviceaccount substrate-setup`

       `(umask 077 && kubectl --context <context> --namespace agent-runtime-substrate-setup create token substrate-setup --audience api.ate-system.svc --duration 1h > <token-file>)`

    6. Make each atespace and its access policy again:
       `kubectl ate create atespace <atespace> --context <context> --token-file <token-file>`
       and
       `kubectl ate create access-policy -a <atespace> -f <manifest> --context <context> --token-file <token-file>`.
       Git declares no atespace, access policy or actor template yet. Declare
       each before the flag is on in an environment.
    7. Make each actor template again, which starts its golden build:
       `kubectl ate create actor-template -f <manifest> --context <context> --token-file <token-file>`.
    8. Check that an agent sandbox starts. Run
       `kubectl ate create actor <name> --template <atespace>/<template> -a <atespace> --context <context> --token-file <token-file>`
       and then
       `kubectl ate resume actor <name> -a <atespace> --context <context> --token-file <token-file>`.
       After that, suspend and delete that actor.
    9. Delete `<token-file>`. If step 5 made the namespace, delete it:
       `kubectl --context <context> delete namespace agent-runtime-substrate-setup`.
       Then take the two values of step 2 out again, and run
       `kore platform up --env <environment>`. The store is then closed, and the
       list of owners is `kore-no-bootstrap-owner` again.

    Until step 6 is complete, only the setup account and the parts of Substrate
    in item 14 have a right. The full run must test this rebuild.

12. Kore installs no `ate-idp-server`: no workload, Service or network policy of
    it. The configuration of `ate-api-server` keeps the issuer
    `https://idp.ate-system.svc`, which names no server.

13. The default of `apiServer.bootstrapOwners` is `kore-no-bootstrap-owner`,
    which names nobody. `ate-api-server` makes each account in the list a global
    owner while it is there. An environment names the ServiceAccount of the setup
    pod only for the first setup or a rebuild. The next change takes it out.

14. Some parts of Substrate have rights without a stored access policy.
    `ate-api-server` gives a system role to a client by the identity in its
    certificate, which names a ServiceAccount in `ate-system`. These are the
    roles of release v1.1.0, from `cmd/ateapi/internal/authz/model.fga`:

    - `controller`, for `ate-controller`: create, list, read, update, delete and
      drain workers.
    - `egress_gateway`, for `atenet-egress`: list actors. In each atespace, read
      an actor and its egress policy, and mint an actor token and an actor
      certificate.
    - `ingress_router`, for `atenet-router`: list actors. In each atespace,
      resume an actor.
    - `atelet`, for `atelet`: read the egress policy of an actor in each
      atespace.
    - `api_server_sidecar`, for `ate-api-server` and its sidecar, which have one
      identity: read an actor in each atespace.

    `atelet` also makes some calls that no policy controls. It registers workers,
    reports crashes and snapshot states, asks for a suspend, and mints actor
    tokens and certificates. `ate-api-server` permits each of these calls only
    from the `atelet` on the node of that worker or actor. Check this list at
    each upgrade of Substrate.

15. No part of Substrate has a system-critical priority class, and Kore renders
    no pod quota for those classes. Upstream runs `atelet` at
    `system-cluster-critical`. An environment of Kore can have one node, which
    also runs databases. On such a node, a critical pod that does not fit
    preempts another pod. The kubelet also never evicts a critical pod, so it
    does not apply the size limit of its `emptyDir` volume.

    The cost: the kubelet can evict `atelet`. While a node is under disk
    pressure, the kubelet then refuses the new `atelet` pod, and only `atelet`
    removes files below `/var/lib/ate`. So a person may have to free the disk, with
    the steps in the `NOTICE` of the chart.
    Owner-main agreed on 2026-12-23.

11. The database of Agent Substrate is the PostgreSQL of the upstream manifest,
    with one replica. Its claim of 10 GiB has the class `kore-standard`, and no
    backup covers it. The database holds the atespaces, the actor templates, the
    actors, the golden tags and the access policies.

    This is an exception to
    [Data outlives its workload](../../../principles/safety/data-outlives-its-workload.md).
    Thus Kore keeps no fact only in this database. The exception ends before
    actor snapshots are on, or before a second product uses the database.

    The golden tags are in this database. After its loss, the golden snapshots in
    the store are orphans. So rebuild the store and the database together.

    On a cluster that holds a signed-in agent sandbox or stored data, the
    rebuild needs a recorded yes before it starts, from the one whom
    [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md)
    names for destruction of data. The holder of each signed-in agent sandbox is
    told first, because the rebuild ends the sign-in. An agent or a person then
    runs it, with the access that the environment gives, and a second one checks
    that no actor state is left. On a throwaway local cluster no yes is needed.

    In the commands, `<environment>` is the environment of the cluster, and
    `<context>` is its `kubeContext` in
    `infra/environments/<environment>/environment.yaml`. Run each node command
    as root on each node of `kubectl --context <context> get nodes`. On the local
    cluster, run it as `docker exec <node> <command>`.

    1. Delete each worker pod and the actor state.

       First see that no marked agent sandbox runs. No command here shows the
       mark, so treat each agent sandbox as a marked one. Run
       `ls -A /var/lib/ate/actors` on each node. If a list is not empty, an agent
       sandbox can run there, and the rebuild needs the yes above.

       Then save each worker pool, because step 7 makes it again:
       `kubectl --context <context> get workerpools.ate.dev --all-namespaces -o yaml > <pools-file>.new && mv <pools-file>.new <pools-file>`.
       Remove each `resourceVersion`, `uid` and `status` field from the file. If
       `<pools-file>` is there from a run that stopped, keep it and do not write it
       again.

       A get that finds no pool also ends with success. So before you delete the
       pools here, and before step 3 deletes anything, look that `<pools-file>`
       lists each worker pool of the cluster.

       Then delete the worker pools:
       `kubectl --context <context> delete workerpools.ate.dev --all --all-namespaces`.
       Make sure that
       `kubectl --context <context> get pods --all-namespaces -l ate.dev/worker-pool`
       shows no pod.

       Then run this on each node:
       `find /var/lib/ate/actors /var/lib/ate/snapshots -xdev -mindepth 1 -delete`.
       The second one runs `ls -A /var/lib/ate/actors /var/lib/ate/snapshots` on
       each node and checks that each list is empty.

    2. In `infra/environments/<environment>/values/platform-substrate.yaml`, set
       `store.substrateWrites` to `true`, and set `apiServer.bootstrapOwners` to
       `[system:serviceaccount:agent-runtime-substrate-setup:substrate-setup]`.
       That is the setup account of this rebuild. List that file under
       `componentValues` for `kore-agent-substrate` in the `environment.yaml` of
       the environment.
    3. Delete the database and the store with their data:
       `kubectl --context <context> --namespace ate-system delete statefulset postgres ate-golden-store --ignore-not-found`
       and then
       `kubectl --context <context> --namespace ate-system delete persistentvolumeclaim data-postgres-0 data-ate-golden-store-0 --ignore-not-found`.
    4. Run `kore platform up --env <environment>`. It makes an empty database and
       an empty store. The start of the database makes the roles and the schema.
    5. Act as the setup account. Without `--token-file`, `kubectl ate` acts as a
       shared fallback account, which has no right here. Make the account. If the
       namespace or the account is there already, skip its command.

       `kubectl --context <context> create namespace agent-runtime-substrate-setup`

       `kubectl --context <context> --namespace agent-runtime-substrate-setup create serviceaccount substrate-setup`

       Write no token to a file, to a command argument or to the screen. Each
       `kubectl ate` command of steps 6 to 8 reads a new token from a pipe, with
       `--token-file -`. In these commands, `<token-pipe>` stands for this text,
       with its pipe sign:

       `kubectl --context <context> --namespace agent-runtime-substrate-setup create token substrate-setup --audience api.ate-system.svc --duration 10m |`

    6. Make each atespace and its access policy again:
       `<token-pipe> kubectl ate create atespace <atespace> --context <context> --token-file -`
       and
       `<token-pipe> kubectl ate create access-policy -a <atespace> -f <manifest> --context <context> --token-file -`.
       Git declares no worker pool, atespace, access policy or actor template yet.
       Declare each before the flag is on in an environment.
    7. Make each worker pool again with
       `kubectl --context <context> apply -f <pools-file>`, and wait until each pod
       of `kubectl --context <context> get pods --all-namespaces -l ate.dev/worker-pool`
       is ready. Then make each actor template again, which starts its golden
       build:
       `<token-pipe> kubectl ate create actor-template -f <manifest> --context <context> --token-file -`.
    8. Check that an agent sandbox starts. Run
       `<token-pipe> kubectl ate create actor <name> --template <atespace>/<template> -a <atespace> --context <context> --token-file -`
       and then
       `<token-pipe> kubectl ate resume actor <name> -a <atespace> --context <context> --token-file -`.
       After that, suspend and delete that actor. Put `<token-pipe>` in front of
       each of these commands too, with `--token-file -`.
    9. If step 5 made the namespace, delete it:
       `kubectl --context <context> delete namespace agent-runtime-substrate-setup`.
       Then take the two values of step 2 out again, and run
       `kore platform up --env <environment>`. The store is then closed, and the
       list of owners is `kore-no-bootstrap-owner` again.

    A run that stopped can go on. In steps 6 to 8, skip each atespace, access
    policy, actor template and actor that is there already. Do not do step 3
    again after step 6 started, because it deletes what the rebuild made.

    Until a live spec has run these steps, do not run them on a shared cluster
    without the yes of owner-main, and ask owner-main before you continue a run
    that stopped.

    Until step 6 is complete, only the setup account and the parts of Substrate
    in item 14 have a right. The full run must test this rebuild.

12. Kore installs no `ate-idp-server`: no workload, Service or network policy of
    it. The configuration of `ate-api-server` keeps the issuer
    `https://idp.ate-system.svc`, which names no server.

13. The default of `apiServer.bootstrapOwners` is `kore-no-bootstrap-owner`,
    which names nobody. `ate-api-server` makes each account in the list a global
    owner while it is there. An environment names the ServiceAccount of the setup
    pod only for the first setup or a rebuild. The next change takes it out.

14. Some parts of Substrate have rights without a stored access policy.
    `ate-api-server` gives a system role to a client by the identity in its
    certificate, which names a ServiceAccount in `ate-system`. These are the
    roles of release v1.1.0, from `cmd/ateapi/internal/authz/model.fga`:

    - `controller`, for `ate-controller`: create, list, read, update, delete and
      drain workers.
    - `egress_gateway`, for `atenet-egress`: list actors. In each atespace, read
      an actor and its egress policy, and mint an actor token and an actor
      certificate.
    - `ingress_router`, for `atenet-router`: list actors. In each atespace,
      resume an actor.
    - `atelet`, for `atelet`: read the egress policy of an actor in each
      atespace.
    - `api_server_sidecar`, for `ate-api-server` and its sidecar, which have one
      identity: read an actor in each atespace.

    `atelet` also makes some calls that no policy controls. It registers workers,
    reports crashes and snapshot states, asks for a suspend, and mints actor
    tokens and certificates. `ate-api-server` permits each of these calls only
    from the `atelet` on the node of that worker or actor. Check this list at
    each upgrade of Substrate.

15. No part of Substrate has a system-critical priority class, and Kore renders
    no pod quota for those classes. Upstream runs `atelet` at
    `system-cluster-critical`. An environment of Kore can have one node, which
    also runs databases. On such a node, a critical pod that does not fit
    preempts another pod. The kubelet also never evicts a critical pod, so it
    does not apply the size limit of its `emptyDir` volume.

    The cost: the kubelet can evict `atelet`. While a node is under disk
    pressure, the kubelet then refuses the new `atelet` pod, and only `atelet`
    removes files below `/var/lib/ate`. So a person may have to free the disk, with
    the steps in the `NOTICE` of the chart.
    Owner-main agreed on 2026-12-23.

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
- A node drain evicts the one pod of the database and of the API server.
  Agent Substrate does not work until each pod is ready again.
