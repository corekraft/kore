---
status: accepted
summary: "Five temporary exceptions for agent-runtime on kore-nonprod only: a platform component installs its chart, it runs one replica, with Recreate and no disruption budget, the claim of its records is in the workload release, a person compares the GitHub ranges by hand, and no backup covers the claim."
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0363: agent-runtime runs on kore-nonprod as a platform component with one replica, for a limited time

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md), [The GitHub App private key of agent-runtime is a recorded exception to secrets living only in the store](0362-the-github-app-private-key-of-agent-runtime-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)

## Context

A Service record accepts only the components `frontend` and `bff`, so the golden
path cannot deploy agent-runtime. The Substrate adapter of agent-runtime keeps
its records in one directory, and only one instance can use that directory. The
ticket
[fix(agent-runtime): the Substrate adapter keeps its records through a restart](https://github.com/corekraft/kore/issues/8400)
moved them there from memory.

## Decision

owner-main decided five exceptions, four on 2026-12-23 and one on 2026-12-24.
Each one applies to
agent-runtime on kore-nonprod only.

### A platform component installs the chart

The component is `kore-agent-runtime`, and its flag is `agent-runtime-service`.
The ticket
[feat(agent-runtime): register the service in kore-nonprod with the flag off](https://github.com/corekraft/kore/issues/7369)
adds them.

- The platform component installs the chart of agent-runtime. Its flag is off.
- The component has its own namespace, `agent-runtime--nonprod`.
- The render of the component fails while the image has no sha256 digest. The
  signature policy of kore-nonprod refuses an agent-runtime image with no signature of the app
  image workflow.
- The chart creates no namespace `agent-sandboxes` and grants no right on pods
  or Secrets. Its one network policy is for the pod of the service.
- The exception ends when the golden path can deploy a service component. The
  ticket is [feat(app-release): the golden path deploys a service component with its own chart values, off](https://github.com/corekraft/kore/issues/8569).

### The service runs one replica, with no rolling update and no budget

The service does not follow three parts of
[Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md):

- It runs one replica, not two.
- An update stops the old pod before the new pod starts (`Recreate`). No surge
  pod starts.
- It has no disruption budget.

The reason is that only one instance can use the records.

An update has these effects:

- The API stops until the new pod is ready.
- With Substrate, the records of the agent sandboxes stay on a retained volume of
  the chart. The new pod reads them, so get, stop, the quota and the expiry sweep
  still see the actors. No signed-in agent sandbox starts before this volume is
  there. The platform component installs only that chart, a removal of the
  release keeps the claim, and only a person deletes it.
- The count against the limits of the node is in memory. The new pod does not
  count the actors that started before the update.

An update closes each open terminal. Do not update the service while a person is
in a sign-in terminal.

The exception ends when two instances can share the records. In each case it
ends before the second lane moves to an agent sandbox, and before prod.

The admission policy of the flag `workload-defaults-admission` does not read the
namespace of this component. The policy matches only a namespace with the label
`platform.kore.dev/activation-generation`. Only `kore app up` puts that
label on a namespace. So the policy does not refuse the one replica or the
missing budget, and it needs no exemption. A change that puts the label on
this namespace adds an exemption first.

### The volume of the records is in the workload release

agent-runtime does not follow one part of
[Data outlives its workload](../../../principles/safety/data-outlives-its-workload.md).
Its claim `agent-runtime-records` is in the workload chart, not in a resources
release that is ready first. The reason: the platform component installs one
chart. The data stays: the claim has `helm.sh/resource-policy: keep`, the class
keeps the volume, and only a person deletes the claim. The exception ends when
the golden path can deploy a service component, and in each case before prod.

### No backup covers the records

agent-runtime does not follow one part of
[Restore drills prove each backup](../../../principles/safety/restore-drills-prove-each-backup.md):
its claim `agent-runtime-records` keeps its data and has no backup. So no drill
runs. A record only names an actor that Substrate holds, with its holder and its
times. The ticket for the backup is
[feat(agent-runtime): a backup with a restore drill covers the records of the agent sandboxes](https://github.com/corekraft/kore/issues/8917).

The risk: the expiry sweep reads the same records. So an agent sandbox without a
record never ends by itself, and its sign-in stays alive.

Nobody deletes or overwrites the claim while an actor lives. After a loss, a
person ends each actor without a record on the same day. No actor ends before a
ticket records each yes that the steps below name. Where the cluster has an
egress gateway, it stays at 0 until that ticket holds the answer of the owner.
No new agent sandbox starts before a person completes these steps.

To see a loss, the operator compares the actor list of `kubectl-ate` with the
record files, as steps 2 to 4 below do. The operator does this after each start
of the service on kore-nonprod, and after each restore or change of the volume.
This is a manual step and an exception to
[It just works](../../../principles/platform/it-just-works.md), because no check
does it yet. This exception ends when
[feat(agent-runtime): a check finds an agent sandbox that has no record](https://github.com/corekraft/kore/issues/8918)
runs, at the latest on 2027-01-31.

The exception for the backup ends when a backup with a passed restore drill
covers the claim. In each case it ends before prod, before the second lane moves
to an agent sandbox, and at the latest on 2027-01-31. The first of these counts.

#### The steps after a loss

The operator does these steps. Each run needs a yes of owner-main. For a sandbox
with a sign-in, it also needs the yes of its owner. An actor without a record
shows no holder and no sign-in, so treat each one as an actor with a sign-in.
These steps are not proven on a cluster yet.

Before a suspend or a delete, the operator writes a request on the open ticket
of the backup exception. That ticket is
[feat(agent-runtime): a backup with a restore drill covers the records of the agent sandboxes](https://github.com/corekraft/kore/issues/8917).
The request gives the number of actors without a record, never an actor name, an
id or a person. There owner-main records the yes of owner-main and, for a sandbox
with a sign-in, the yes of its owner. Do not suspend or delete before the ticket
holds each yes. A message alone is not a yes.

In these commands, `<token-pipe>` stands for this text, with its pipe sign:

`kubectl --context kore-nonprod --namespace agent-runtime--nonprod create token agent-runtime --audience api.ate-system.svc --duration 10m |`

It makes a token of the service account that git makes the editor of the
atespace `agent-runtime`. The values `caller.name` and `caller.namespace` of
`kore-agent-substrate` name that account. Each token lives 10 minutes. It goes
through the pipe only. Do not write it to the screen, to a command argument or
to a file.

1. First, show that the store accepts no write:
   `kubectl --context kore-nonprod --namespace ate-system get pod ate-golden-store-0 -o 'jsonpath={.spec.volumes[?(@.name=="rights")].secret.items[0].key}'`.
   It shows `s3-closed.json`. The command
   `kubectl --context kore-nonprod --namespace ate-system get pod ate-golden-store-0`
   shows `2/2` in the column `READY`. With another answer, the writes can be
   open. Then do not suspend an actor without a record, because a suspend can
   upload its memory. Close the writes first, with no golden build in progress.
2. List the actors:
   `<token-pipe> kubectl ate get actors -a agent-runtime --context kore-nonprod --token-file -`.
3. Read the ids of the records. The API of the service shows each caller only
   its own sandboxes, so the record files are the full list. The route of the
   owner notices is the one exception, and it shows marked agent sandboxes only.
   The operator runs this one command, which reads file names only:
   `kubectl --context kore-nonprod --namespace agent-runtime--nonprod exec deployment/agent-runtime -- ls -A /var/lib/agent-runtime/records`.
   Do not put the content of a record file in a message.
4. Compare the two lists. The actor `sandbox-<id>` has a record when the file
   `<id>.json` is there.
5. Where the cluster has an egress gateway, set it to 0:
   `kubectl --context kore-nonprod --namespace ate-system scale deployment/atenet-egress --replicas=0`.
   Then show that no pod of the gateway runs:
   `kubectl --context kore-nonprod --namespace ate-system get pods -l app=atenet-egress`.
   It shows `No resources found in ate-system namespace.` A pod can take one
   minute to stop. Until it shows this, run the command again.

   While the count is 0, no sandbox that stays has a way out. After step 9, run
   the `scale` command of this step with `--replicas=1`. If the service stays
   off, say so on the ticket instead. An install of `kore-agent-substrate` also
   sets the count to 1 again. So from the scale to 0, run no `platform up` on
   kore-nonprod until you finish step 9 and the ticket holds the answer.
6. For each actor without a record, ask for a yes with the request on the
   ticket. Without a record the holder is not known. On kore-nonprod one named
   person signs in: ask that person. Wait until the ticket records the yes.
   Without that record, do not suspend the actor and do not delete it.
7. Suspend each actor without a record:
   `<token-pipe> kubectl ate suspend actor <name> -a agent-runtime --context kore-nonprod --token-file -`.
8. Delete it. Do this also when the suspend fails:
   `<token-pipe> kubectl ate delete actor <name> -a agent-runtime --context kore-nonprod --token-file -`.
9. List the actors again with the command of step 2. Each actor in the list has
   a record.

[Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md)
tells how to close the writes. Its step 8 has the form of steps 7 and 8.

## The service reaches GitHub by address

owner-main approved this design on 2026-12-23, for kore-nonprod and one agent
sandbox.

- The network policy of the service pod lets it send TCP 443 to four IPv4
  ranges of GitHub. The ranges are in
  `infra/environments/nonprod/values/agent-runtime.yaml`.
- The policy limits addresses, not host names. GitHub holds content of other
  persons in these ranges. The service has no list of GitHub host names yet.
  Until that list and the refusal of redirects are on main and in the installed
  image, no GitHub App key and no GitHub token is on kore-nonprod. See
  [feat(agent-runtime): the service calls only the listed GitHub hosts and follows no redirect](https://github.com/corekraft/kore/issues/8924).
  The same condition holds for the entry of the key in
  [The GitHub App private key of agent-runtime is a recorded exception to secrets living only in the store](0362-the-github-app-private-key-of-agent-runtime-is-a-recorded-exception-to-secrets-living-only-in-the-store.md#entry-of-the-key).
- The token issuer gets no public route. The service reads its key set from
  Keycloak in the cluster, on port 8080.
- Run `mise run github-ranges-compare` before each `platform up`. It fails when
  GitHub no longer names a range. This is a manual step and an exception to
  [It just works](../../../principles/platform/it-just-works.md), because no job
  runs the compare yet. GitHub changes these ranges seldom, and with an old range
  the service reaches less, not more. The exception ends when
  [feat(agent-runtime): a scheduled job compares the GitHub ranges of kore-nonprod and reports a difference](https://github.com/corekraft/kore/issues/8893) runs, at the
  latest on 2027-01-31.
- Before a person signs in, a proof from the service pod on kore-nonprod shows
  that GitHub answers. It also shows no answer from a public address outside the
  ranges, a node address and `169.254.169.254`. It shows no answer from a pod in
  a namespace that the policy does not name.
- When GitHub does not answer through the four ranges, report the address. Do
  not widen a range.

## Consequences

- [It just works](../../../principles/platform/it-just-works.md) and
  [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md)
  name this exception.
- [Data outlives its workload](../../../principles/safety/data-outlives-its-workload.md)
  names it too.
- The compare of the GitHub ranges by hand is a manual step until
  [feat(agent-runtime): a scheduled job compares the GitHub ranges of kore-nonprod and reports a difference](https://github.com/corekraft/kore/issues/8893)
  runs.
- An update of agent-runtime on kore-nonprod is a short outage of its API, and
  it loses the count against the limits of the node.
- A later record supersedes this one when all five exceptions end.
