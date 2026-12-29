---
status: accepted
summary: Kore installs Agent Substrate from unchanged copies of the upstream files of one pinned commit, and each change of Kore stays apart from the copy with its reason.
date: 2026-12-23
last-verified: 2026-12-28
---

# ADR 0368: Kore installs Agent Substrate from unchanged copies of its upstream files

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
- [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md), for the delete of an agent sandbox with a sign-in or work

## Context

Agent Substrate v1.1.0 ships no Helm chart. Its setup program builds the images
from source and applies the manifests. Kore installs each component from a
release.

A person must also see each change that Kore makes to a file of another project.
Owner-main set the conditions for the copies on 2026-12-23. They are in the
ticket [feat(agent-runtime): a platform component installs a pinned Agent Substrate with a memory limit for each part, off](https://github.com/corekraft/kore/issues/8479).

The record [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md)
gives destruction of data to the advisor or to a brief with a challenger. That
is so also where a rule names the owner. This record makes one exception: the
delete of an agent sandbox with a sign-in or work. Owner-main decided on
2026-12-24 that this delete needs the owner's yes. Nobody can bring back a
sign-in or lost work. Each other case stays as that record says.

This is the recorded exception that is stricter, as
[Agents have full autonomy, except for money](../../../principles/safety/agents-have-autonomy-except-for-money.md)
permits: an agent can make the limit stricter.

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
   each labelled namespace. It admits the pods of the setup Job, with the label
   `app=substrate-setup` in `agent-runtime-substrate-setup`, only while the
   bootstrap list names that Job. The Job makes the atespace, the access policy
   and the actor template, so it needs the API.

   `atenet-router` admits only the pods of `agent-runtime`, in place of each
   source. `atenet-egress` admits only the worker pods of
   `agent-sandbox-workers`, in place of those of each namespace. A new policy
   limits where the egress gateway connects.

   Kore installs no `ate-system-observability` of upstream, because each
   ingress rule of Kore names its sources. The metrics and health ports then
   admit only the probes of the node.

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

11. The database of Agent Substrate is the PostgreSQL of the upstream manifest,
    with one replica. Its claim of 10 GiB has the class `kore-standard`, and no
    backup covers it. The database holds the atespaces, the actor templates, the
    actors, the golden tags and the access policies.

    This is an exception to
    [Restore drills prove each backup](../../../principles/safety/restore-drills-prove-each-backup.md)
    for the store and the database, on kore-local and kore-nonprod only, until
    2027-01-31. Before that date, a backup with a restore drill exists, or a drill
    shows that the setup Job and the golden build make the atespace, the access
    policy, the actor template, the golden snapshots and their tags again from
    git. The records of the actors do not come back; so the drill starts from a
    cluster with no agent sandbox. Before prod, one of the two exists in each
    case.

    This is an exception to
    [Data outlives its workload](../../../principles/safety/data-outlives-its-workload.md).
    Thus Kore keeps no fact only in this database. The exception ends before
    actor snapshots are on, or before a second product uses the database.

    The golden tags are in this database. After its loss, the golden snapshots in
    the store are orphans. So rebuild the store and the database together.

    Before step 1, turn `agent-runtime.sandbox-api` off, and see that the
    environment applied it. Keep it off until step 9, the close, shows a closed
    store and no setup account.

    No command lists the atespaces before step 4. These steps make only the
    atespace `agent-runtime` again. Git declares no other one. So each other
    atespace is lost: the decision on the list says that it accepts this loss. A
    directory of an actor on a node that the list does not name stops the
    rebuild, also when it belongs to another atespace.

    Then make the list of the agent sandboxes. Use the step of the image change
    that lists and deletes each agent sandbox. Use only its sources, its stop
    rules and its request with the list. When the database still answers, read
    all three sources.

    Do not use its condition about the delete rules, its delete or wait, or its
    pull request. Do not use its two count rules.

    The rebuild deletes nothing by the API first, and after the loss of the
    database the API cannot delete. So the request gives each record and each
    name that you found in the directories. A name there is the UID of an actor,
    so no record gives it. The decision accepts exactly those names.

    Its check of the pull request does not apply. The rebuild changes no image,
    and step 1, the delete of the actor state, ends each sandbox. Its conditions
    for open writes are true after step 3, the delete of the database.

    After the loss of the database, read only two sources: the directories of
    each node and the records. The third source is the list of each holder. It
    comes from the database, so the loss of the database also removes it. Use two
    sources for this case only.

    Tell the holder of each agent sandbox with a sign-in or work first. The
    rebuild ends the sign-in, and it can lose the work. Read the sources again
    directly before step 1, the delete of the actor state. If they show a
    sandbox or a directory name that the request does not give, stop.

    Some clusters hold stored data, or an agent sandbox with a sign-in or work.
    There the rebuild starts only after a recorded decision on this exact list.
    The decision goes by the way of
    [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md):
    the advisor, or a brief with a challenger.

    The rules of that step for work, for the holder's confirmation and for the
    sign-in mark apply here, too. A sandbox with a sign-in or work, or in doubt,
    goes only after the owner's yes that names that sandbox, through owner-main.
    That yes stands before you delete a worker pool in step 1, because atelet
    then removes actor state. Record each yes as that step says. On a
    throwaway local cluster with no agent sandbox that has a sign-in or work, no
    decision is necessary.

    An agent or a person then runs the rebuild, with the access that the
    environment gives. A second one looks for actor state and must find none. If
    a command fails, or a check is not true, stop at that step. The store writes
    and the setup account can be open from step 4, the platform up. If you stop
    there or later, do step 9, the close, before you leave.

    In the commands, `<environment>` is the environment of the cluster, and
    `<context>` is its `kubeContext` in
    `infra/environments/<environment>/environment.yaml`. Run each node command
    as root on each node of `kubectl --context <context> get nodes`. On the local
    cluster, run it as `docker exec <node> <command>`.

    1. Delete each worker pod and the actor state.

       From here on there is no way back for the sandboxes; step 3 deletes the
       database, too. The records
       show the mark in `spec.signIn`. Treat a sandbox with no record as one
       with a sign-in or work. Run `ls -A /var/lib/ate/actors` on each node. If a list is
       not empty, an agent sandbox can run there. Then go on only with the
       decision above.

       Then save each worker pool, because step 7, the worker pool step, makes it again:
       `kubectl --context <context> get workerpools.ate.dev --all-namespaces -o yaml > <pools-file>.new && mv <pools-file>.new <pools-file>`.
       Remove each `resourceVersion`, `uid` and `status` field from the file. If
       `<pools-file>` is there from a run that stopped, keep it and do not write it
       again.

       A get that finds no pool also ends with success. So look that
       `<pools-file>` lists each worker pool of the cluster. The pool
       `agent-runtime` can be absent from it, because git makes that pool. Do this
       before you delete the pools here. Do it also before step 3, the delete of
       the database.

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
       That is the setup account of this rebuild. In the same file, set
       `setup.image` to the image of the service with its digest. With the setup
       account in the list, the chart also renders the setup Job. List that file under
       `componentValues` for `kore-agent-substrate` in the `environment.yaml` of
       the environment. Until step 3 deletes the database, taking these values out
       again takes back the values only, not the deleted sandboxes.
    3. Delete the database and the store with their data. This step does not go
       back:
       `kubectl --context <context> --namespace ate-system delete statefulset postgres ate-golden-store --ignore-not-found`
       and then
       `kubectl --context <context> --namespace ate-system delete persistentvolumeclaim data-postgres-0 data-ate-golden-store-0 --ignore-not-found`.

       The record of the golden digests still names the snapshots of the old store. Remove its key:
       `kubectl --context <context> --namespace agent-runtime-substrate-setup patch configmap golden-snapshot-digests --type merge --patch '{"data":{"digests.json":null}}'`.
    4. Run `kore platform up --environment <environment>`. It makes an empty
       database and an empty store. The start of the database makes the roles and
       the schema. It also opens the store writes and the setup account, until
       step 9, the close.
    5. Act as the setup account. Without `--token-file`, `kubectl ate` acts as a
       shared fallback account, which has no right here. The platform up made the
       account. Make no account by hand, because it stops the next install. This
       command must show the account:

       `kubectl --context <context> --namespace agent-runtime-substrate-setup get serviceaccount substrate-setup`

       Write no token to a file, to a command argument or to the screen. Each
       `kubectl ate` command of step 8, the test sandbox, reads a new token from a pipe, with
       `--token-file -`. In these commands, `<token-pipe>` stands for this text,
       with its pipe sign:

       `kubectl --context <context> --namespace agent-runtime-substrate-setup create token substrate-setup --audience api.ate-system.svc --duration 10m |`

    6. Step 4, the platform up, also ran the setup Job. The Job makes the atespace `agent-runtime`,
       its access policy and its actor template from git. Go on only if the
       platform up ended with no error. If it fails, do step 9, the close, and
       stop. The Job makes no other atespace again; the decision on the list
       accepted that.
    7. The platform up made the pool `agent-runtime` from git. Take that pool out of
       `<pools-file>`, so that `kubectl` does not write it too. Then make each
       other worker pool again with
       `kubectl --context <context> apply -f <pools-file>`. If the file holds no
       other pool, skip this command. Wait until each pod of
       `kubectl --context <context> get pods --all-namespaces -l ate.dev/worker-pool`
       is ready. If it fails, do step 9, the close, and stop.
    8. Record the golden digest while the writes are open: do the golden record step of the image
       change. Go on only when you see what that step asks for. While the build is not complete, run
       it again later, as that step says. Where that step says to close the writes, do the close of
       this rebuild instead. With `result different`, or with another failure of the Job, do that
       close and stop. After a good record, check that an agent sandbox starts.

       An earlier run can leave its test actor. Then first run the suspend and the
       delete below with the `<name>` of that run. Run the delete also when the
       suspend fails. Go on when the delete ends with no error or answers
       `NotFound`.

       `<atespace>` is `agent-runtime`, and
       `<name>` is a name that no actor has. `<template>` is `metadata.name` in
       the output of this command:
       `kubectl --context <context> --namespace agent-runtime-substrate-setup get configmap substrate-setup -o jsonpath='{.data.actor-template\.json}'`.
       Then run
       `<token-pipe> kubectl ate create actor <name> --template <atespace>/<template> -a <atespace> --context <context> --token-file -`
       and then
       `<token-pipe> kubectl ate resume actor <name> -a <atespace> --context <context> --token-file -`.
       After that, suspend and delete that actor. Run
       `<token-pipe> kubectl ate suspend actor <name> -a <atespace> --context <context> --token-file -`
       and then
       `<token-pipe> kubectl ate delete actor <name> -a <atespace> --context <context> --token-file -`.
    9. Take the values of step 2, the values change, out again, and run
       `kore platform up --environment <environment>`. It also removes the setup
       account. The store is then closed,
       and the list of owners is `kore-no-bootstrap-owner` again.

       Show this with two steps of the image change. From the step that closes the
       writes, use only its two waits and its two checks. Do not use its pull
       request, because step 9, the close, already ran the platform up.

       Then do the refusal check, with each of its commands. Where it says to
       close the writes again, do this close again. Then verify the golden digest, as the verify step
       of the image change says. With `result different`, or when its Job fails, no agent sandbox starts.
       Only after all of these checks, and only when the golden record and the test sandbox passed,
       turn `agent-runtime.sandbox-api` on again.

    A run that stopped can go on. If step 9, the close, ran, do the values change
    and the platform up again. Do not delete the database again after the
    platform up ended with no error, because it deletes what the rebuild made.

    A second run finds fewer sandboxes than the recorded list names, because the
    first run removed them. Keep that list, its decision and each recorded yes.
    Go on only if no source shows a sandbox that the list does not name. The
    test actor of step 8
    is not such a sandbox.

    Until a live spec has run these steps, do not run them on a shared cluster
    without the yes of owner-main, and ask owner-main before you continue a run
    that stopped.

    Step 6 is the check of the setup Job. Until it is complete, only the setup
    account and the parts of Substrate in item 14 have a right. The full run must test this rebuild.

12. Kore installs no `ate-idp-server`: no workload, Service or network policy of
    it. The configuration of `ate-api-server` keeps the issuer
    `https://idp.ate-system.svc`, which names no server.

13. The default of `apiServer.bootstrapOwners` is `kore-no-bootstrap-owner`,
    which names nobody. `ate-api-server` makes each account in the list a global
    owner while it is there. An environment names the setup account only for a
    first setup, a rebuild or a new sandbox image. The next change takes it out.

    A change of the sandbox image has these steps, in this order. `<environment>`
    and `<context>` are as the rebuild steps say. Keep `agent-runtime.sandbox-api`
    off from step 1, the list and delete step. Step 7 turns it on again. If a
    command fails, or a check is not true, stop at that step.

    The store writes can be open after step 2, the platform up. If you stop there or later, do step 4,
    the close of the writes, before you leave.

    1. This step has a condition: the rules by which a delete ends a marked
       sandbox are on `main`. With them, a delete also frees the place of the
       sandbox. Their record has this title.
       [While the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts](https://github.com/corekraft/kore/blob/582e50f976af7a29d05773186a92e0b0009abaa1/docs/domains/agent-runtime/decisions/0375-while-the-service-has-no-archive-adapter-a-marked-agent-sandbox-ends-with-no-archive-and-no-unmarked-one-starts.md).

       Make sure that `agent-runtime.sandbox-api` is off, and that the
       environment applied it, before the first delete. Otherwise a new sandbox
       can start between two steps.

       Then make the list of the agent sandboxes. This list is valid only while
       the environment has one agent sandbox and one user. Change this step
       before there is a second of either. Read these three sources, and change
       nothing:

       - The list of each holder. The `agent-runtime` service of `<environment>`
         shows each caller only the sandboxes that the caller holds or steers, on
         purpose. Each holder calls `GET /api/v1/agent-sandboxes?suborg=<name>`
         with its own token. The one exception is
         `GET /api/v1/agent-sandboxes/owner-notices`: it shows each caller of a
         suborg the marked agent sandboxes of that suborg, with no grant. It does
         not replace this list, because it shows no unmarked one.
       - The directories of each node. As root on each node of
         `kubectl --context <context> get nodes`, run
         `ls -A /var/lib/ate/actors /var/lib/ate/snapshots`.
       - The records of the service, on its retained volume.
         `<service namespace>` is `agent-runtime--nonprod` on kore-nonprod and
         `agent-runtime` on kore-local. Run
         `kubectl --context <context> --namespace <service namespace> exec deployment/agent-runtime -- ls -A /var/lib/agent-runtime/records`.
         For each `<id>.json` file there, run
         `kubectl --context <context> --namespace <service namespace> exec deployment/agent-runtime -- cat /var/lib/agent-runtime/records/<id>.json`.
         Each record gives `spec.id`, `spec.suborg`, `holder`, `state`,
         `spec.signIn` and `lastActiveAt`. The field `holder` can be null.

       The records name each holder. So they also show a suspended sandbox of a
       holder that does not answer. Stop the step if one of these is true:

       - A command fails.
       - An id has no holder that you know.
       - `/var/lib/ate/actors` has more names, counted over all nodes, than
         there are records.
       - `/var/lib/ate/snapshots` has more names, counted over all nodes, than
         there are records.
       - The list of a holder and the records of that holder differ.

       A name in these directories is the UID of an actor. No record and no list
       of a holder gives a UID. So count the names, and do not match them. More
       names than records show an actor that the service did not make.

       The list cannot show an actor that has no record and no file on a node. An
       actor that a person made with `kubectl ate` can be such an actor.

       A delete by a person or a session has these rules.

       No source shows whether a sandbox holds work, so a missing sign-in mark
       does not show that a sandbox is free. Each agent sandbox counts as one
       with work until its holder confirms in a comment on the ticket of the
       request that it has none.

       Work is one of these three things:

       - a ticket that runs
       - a result that the relay has not yet taken and stored outside the sandbox
       - a file that the holder still needs

       These rules say who the holder is and what the confirmation is:

       - The record names the holder: the person or the session for whom somebody
         started the sandbox. Nobody confirms for another holder. A sandbox also
         counts as one with work when its record names no holder, its holder no
         longer exists or no answer comes.
       - The confirmation names the exact sandbox and the time. It says that the
         sandbox holds none of the three things.
       - A holder that is a session looks at the three things before it writes.
         "Probably empty" is no confirmation.
       - The confirmation counts only for the state at its time. A sandbox that
         somebody used after that time needs a new one.
       - A sandbox with a sign-in mark always needs the owner's yes, also when its
         holder says that it has no work. A record or a mark that you cannot read
         counts as a sign-in mark.
       - The holder writes the confirmation as a comment on the ticket of the
         request. The comment names the session that writes it. A holder that is
         a person writes there that they are the holder, and gives no name. A
         message, or a copy of it by another session, is no confirmation.

       Then write a request with the list in a ticket, before you ask the
       holders to confirm. It gives each sandbox by its id, with its holder and
       what you know is in it. It gives the time of the list. Each holder
       confirms in a comment there. The request and its comments give no private
       content,
       because the repository is public.

       A delete ends the sign-in, and it loses
       the work in the sandbox. The person signs in again after the change.

       Delete a sandbox with a sign-in or work, or in doubt, only after the
       owner's yes that names that sandbox, through owner-main. A yes for a group
       or for "all old ones" is no yes. That yes stands before the first command
       that can remove actor state, also before a worker pool goes. A later
       delete of such a sandbox needs that yes, too.

       Owner-main records each yes as a comment on the ticket of the request,
       before the delete. The comment gives the owner's yes in the owner's words,
       the sandbox id and the time of the yes. It gives no name, no mail address
       and nothing of what is in the sandbox. Without this comment there is no
       yes, and a comment of another session is none.

       Read the three sources again directly before the delete. If `lastActiveAt`
       of a record is after the confirmation of its holder, ask that holder
       again. If they show a sandbox that the request does not name, stop. A
       second run can show fewer, because the first run removed them.

       Then each holder deletes its own sandboxes with
       `DELETE /api/v1/agent-sandboxes/{id}` and its own token. A delete does not
       go back. A delete that stopped half way can run again. A second delete
       answers 200 with the state `GONE`, or 404 with the code
       `SANDBOX_NOT_FOUND`. Neither answer is a failure.

       With no archive adapter, the service refuses the delete of a sandbox
       without the sign-in mark with 409 and the code `ARCHIVE_NOT_CONFIRMED`.
       Then stop and ask agent-runtime.

       The calls need the caller check of the service, which the flag
       `agent-runtime.caller-tokens` turns on.

       An end by the service is different. It asks nobody, and the rules for a
       delete do not stop it. With the settings on `main`, the service ends a
       sandbox in these cases:

       - It is idle too long: 2 hours without the sign-in mark, 24 hours with it.
       - It reaches its last end: 24 hours after its start without the mark,
         168 hours with it.
       - It has the mark and has no sign-in 24 hours after its start.
       - It is lost. Or it has the mark, and it crashed or Substrate suspended it.

       `main` has no archive adapter. So at an end by time, the service deletes a
       marked sandbox with no archive. Its work is lost. A sandbox without the
       mark stays. The service deletes a lost sandbox at once, with no archive.
       It does the same with a marked one that crashed or that Substrate
       suspended.

       The idle end of a marked sandbox comes after 24 hours with no work. The
       record [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md) says
       what counts as work. If nothing that counts happens, the sandbox ends 24
       hours after its start.

       Nobody uses an end by the service to get round the rules for a delete. As
       a step of this procedure, you can wait for the time end of a sandbox with
       a sign-in or work, or in doubt, only after the owner's yes that names that
       sandbox, through owner-main. For a sandbox with work, two more things are
       necessary. Its holder knows the end time. The holder also has the result
       outside the sandbox, or gives it up in a comment on the ticket of the
       request. The service itself ends a sandbox at its time and asks nobody.

       From the start of the wait, nobody starts a new agent sandbox. The wait
       replaces the delete, not the look afterwards: the step goes on only when no
       source shows a sandbox. If one still shows a sandbox, stop and ask the one
       whom
       [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md)
       names for destruction of data. For a sandbox with a sign-in or work, or in
       doubt, that is the owner, through owner-main.

       After the delete or the wait, read the three sources again. Go on only
       when both directories are empty on each node and no other source shows a
       sandbox. If a name stays there, stop and ask agent-runtime. Nobody
       removes it by hand.

       The writes open only on three conditions. No actor has a
       sign-in, no actor has the state suspended and no local snapshot waits for
       an upload.

       The record of these conditions has this title.
       [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md).

       Last, make one pull request with the new `sandbox.image`. In it, name the
       setup account in `apiServer.bootstrapOwners`, set `setup.image` and set
       `store.substrateWrites` to `true`. A spec keeps the sandbox API off with
       that account and with open writes.

       You see: a new start of a sandbox answers 404 with the code `STARTS_OFF`.
       No source shows a sandbox. The pull request holds, with its full head, a
       recorded decision on the exact list of the request. The decision goes by
       the way of
       [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md):
       the advisor, or a brief with a challenger. For each sandbox with a sign-in
       or work, or in doubt, on that list, the decision is the owner's yes that
       names it, through owner-main.

       If a source shows a sandbox, do not merge. Stop and ask the one whom
       [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md)
       names for destruction of data. For a sandbox with a sign-in or work, or in
       doubt, that is the owner, through owner-main. To go back, close the pull
       request.

    2. Read the three sources of step 1, the list and delete step, again, directly
       before this command.
       This command opens the writes, and the merge does not. If a source shows
       a sandbox, stop. Ask the one whom
       [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md)
       names for destruction of data. For a sandbox with a sign-in or work, or in
       doubt, that is the owner, through owner-main. If no source shows one, run
       `kore platform up --environment <environment>`.

       The setup Job makes the template. It looks for actors immediately before,
       and it stops while an actor is in the atespace. On a second run the
       template is there, and the Job prints `changed nothing`. The decision on the pull
       request of step 1, the list and delete step, allows this command. If the
       command or the Job fails, do step 4, which closes the writes again.

       You see: `made actor template sandbox-<12 hex>` in the output of
       `kubectl --context <context> --namespace agent-runtime-substrate-setup logs job/substrate-setup`.
       If the output names a sandbox, end it only as step 1, the list and delete step, says. First get a
       recorded decision on the sandboxes that the output names. The decision goes
       by the way of
       [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md):
       the advisor, or a brief with a challenger. For each sandbox with a sign-in
       or work, or in doubt, that is the owner's yes that names it, through
       owner-main. Then run the command again.

    3. Record the golden digest. Before the first run of this Job, read the record:
       `kubectl --context <context> --namespace agent-runtime-substrate-setup get configmap golden-snapshot-digests -o 'jsonpath={.data.digests\.json}'`.
       Each `snapshotUri` there ends with the tag of a recorded snapshot. Write each of these tags
       into a comment on the ticket of the request. With no output, the comment says that the record
       is empty.

       A run that stopped does not make this read again. It compares with that comment, because the
       record can already hold the new tag. Then run
       `kubectl --context <context> --namespace ate-system create job <record-job> --from=cronjob/golden-digest-record`.
       Each run uses a new Job name.

       You see: `result equal` at the end of
       `kubectl --context <context> --namespace ate-system logs job/<record-job>`.
       The output also names a tag that the comment does not hold.
       Go on only when you see both.

       With no such tag, the build is not complete. This is also true when the store
       holds no golden snapshot, or an upload is not complete. Then run the command
       again later with a new Job name. If there is still no such tag one hour after the first run,
       close the writes with the next step. Then stop, ask agent-runtime and do not turn
       `agent-runtime.sandbox-api` on. With `result different`, no sandbox starts: go to the close
       of the writes.

    4. Make the next pull request on the same day, also when the Job failed.
       Take the account out and set `store.substrateWrites` to `false`. Then run
       `kore platform up --environment <environment>`. Wait for
       `kubectl --context <context> --namespace ate-system rollout status deployment/ate-api-server`
       and for
       `kubectl --context <context> --namespace ate-system rollout status statefulset/ate-golden-store`.

       You see: only `--authz-bootstrap-owners=kore-no-bootstrap-owner` names an
       owner in
       `kubectl --context <context> --namespace ate-system get deployment ate-api-server -o yaml`.

       Then show that the running store pod mounts the closed identities file.
       Run
       `kubectl --context <context> --namespace ate-system get pod ate-golden-store-0 -o 'jsonpath={.spec.volumes[?(@.name=="rights")].secret.items[0].key}'`
       and then
       `kubectl --context <context> --namespace ate-system get pod ate-golden-store-0`.

       You see: `s3-closed.json`, and `2/2` in the column `READY`. With another
       answer, no sandbox starts. The test
       `integration/platform/agent-substrate-store.docker.spec.ts` shows that
       this file refuses a write. It uses keys that it makes for the test.

    5. Make sure that Substrate refuses the account. First run
       `kubectl --context <context> --namespace agent-runtime-substrate-setup get serviceaccount substrate-setup --ignore-not-found`.
       If it prints nothing, run
       `kubectl --context <context> --namespace agent-runtime-substrate-setup create serviceaccount substrate-setup`.
       Then run
       `kubectl --context <context> --namespace agent-runtime-substrate-setup create token substrate-setup --audience api.ate-system.svc --duration 10m | kubectl ate get atespace agent-runtime --context <context> --token-file -`.

       You see: the command fails with `PermissionDenied`. If it succeeds, the
       account is still an owner, so do step 4, the close of the writes, again. After each result, run
       `kubectl --context <context> --namespace agent-runtime-substrate-setup delete serviceaccount substrate-setup --ignore-not-found`.
       Run this delete also when a command of this step fails. A ServiceAccount
       that a person made stops the next install of the chart that lists the
       account.

    6. Verify the golden digest. Run
       `kubectl --context <context> --namespace ate-system create job <verify-job> --from=cronjob/golden-digest-verify`.
       Each run uses a new Job name.

       You see: `result equal` at the end of
       `kubectl --context <context> --namespace ate-system logs job/<verify-job>`.
       With `result different`, no sandbox starts.

    7. Turn `agent-runtime.sandbox-api` on again in one more pull request. Do this only
       when the golden record passed. First
       the close of the writes, the refusal check and the digest check show their
       results. No marked agent sandbox starts before that.

       You see: the spec `agent-substrate-sandbox-api-off` passes on that pull
       request. If it fails, do not merge. To go back, turn the flag off again.

    No live run has tried these steps.

14. Some parts of Substrate have rights without a stored access policy.
    `ate-api-server` gives a system role to a client by the identity in its
    certificate, which names a ServiceAccount in `ate-system`. These are the
    roles of release v1.1.0, from `cmd/ateapi/internal/authz/model.fga`:

    - `controller`, for `ate-controller`: create, list, read, update, delete and
      drain workers.
    - `egress_gateway`: in this install no identity holds it, as item 16, the
      egress gateway, says. `atenet-egress` has instead the role `viewer` of the
      atespace `agent-runtime`, by its access policy. That role only reads. So
      the gateway mints no actor token and no actor certificate.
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

16. The egress gateway opens no TLS traffic and adds no credential. It passes a
    connection on only for a name in `egress.hosts`, on port 443, over IPv4. It
    refuses each private, loopback and link-local address that a name resolves
    to. No identity holds the role that mints actor tokens and certificates.

    Exception: [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md).

    No environment sets `egress.hosts`. While `agent-runtime-service` is on,
    `platform up` reads the hosts from `sandbox-egress-hosts.txt` of
    agent-runtime. Otherwise the list is empty. A change of the feature or of the
    file reaches the gateway at the next `platform up`.

    Reason: a sandbox reaches only the hosts of a list in git, and no part of
    Kore reads its traffic. The gateway never opens the traffic of the sign-in
    and of the model, as this record says:

    - [The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)

    This refines the credential path of the record below. That path has the
    gateway add a credential outside the sandbox. The gateway of this install
    cannot do that. A credential at the gateway needs a new record. That record is [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md). For a made-up value, it changes rule 16 of this record for the grant host only.

    - [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)

    The one credential inside a sandbox stays the one of this record:

    - [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)

17. A Job of Kore keeps a record of the golden snapshots. Each agent sandbox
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

## kore-local

On kore-local, the start of [kore-local starts Agent Substrate and agent-runtime by itself](0446-kore-local-starts-agent-substrate-and-agent-runtime-by-itself.md) opens the store writes and the setup account. It does so only when setup or a new sandbox image needs them, and it closes both again. Items 11 and 13 describe the manual steps for the other environments.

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
- A node drain evicts the one pod of the database and of the API server.
  Agent Substrate does not work until each pod is ready again.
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
