# Move the local services into their suborg namespaces

This runbook is the order of steps for moving the local services into their
suborg namespaces. It is the work of
[Move the local services into their suborg namespaces](https://github.com/corekraft/kore/issues/3875).
It approves no deletion. Each step names what it changes and who decides the
next one.

## What the change does

The local environment has three Service records in `infra/services/`:

| Service               | Organization before | Organization after   |
| --------------------- | ------------------- | -------------------- |
| `undercurrent`        | `canary`            | `canary` (unchanged) |
| `golden-path-example` | `platform`          | `canary`             |
| `delivery-probe`      | `platform`          | `canary`             |

`platform` is the tenant root. The platform chart defines it, and the
organizations directory holds suborgs only, so a Service cannot have a record
of its own in `platform`. Each record now names `canary`, which has a record
in `infra/environments/local/organizations/canary.json`.

The change adds one flag, `record-organization-host`. It is on in `local` and
off in every other overlay, `vps` and `managed-example` included. Both records
list only `local`, so the move acts in local alone, and the records of other
environments do not change. The flag gates two things, and not the record name:

- The ingress host of each Service. On, the host takes the Service record's
  organization, so `golden-path-example` and `delivery-probe` become
  `<service>.canary.kore.internal`. Off, every host takes the platform
  organization. The Keycloak client's redirect URI follows the host.
- The golden-path sign-in target. On, it reads the organization from the
  Service record, so its host matches the ingress host. Off, it builds the host
  from the platform organization.

The record name is never gated. A Service record keeps `canary` whatever the
flag says, because a platform record is refused by the code.

The off state is coherent. With the flag off, the sign-in target and the
ingress hosts name the platform organization, and no Service's namespace moves,
since `suborg-tenancy` is off. Turning the flag off in local is a rollback of
the hosts. It moves `undercurrent` too, whose record already names `canary`, to
its platform host, so a person checks that host after a rollback.

The namespace of each Service does not change while
`suborg-tenancy` is off. Each Service stays in `<service>--local`.

## Order of the steps

1. **Merge the change.** The judge lands the pull request. The flag is on in
   local, so Argo CD applies the new ingress hosts on the next sync.
2. **Let Argo CD apply, and do not remove objects by hand.** Argo CD
   self-heal restores any object that a person removes while the old delivery
   is still applied. Change the record, then wait for the sync. Remove nothing.
3. **Check the sign-in target.** A person runs the golden-path sign-in check
   with `KORE_SIGNIN_SERVICE=golden-path-example` and records the result. The
   check reads the organization from the record, so it calls
   `golden-path-example.canary.kore.internal`.
4. **Check the names resolve.** A person confirms that
   `golden-path-example.canary.kore.internal` and `delivery-probe.canary.kore.internal`
   resolve and are served on the local gateway. The suborg zone of `canary` is
   `canary.kore.internal`, from the organization record.
5. **Put the namespace-change refusal in place first.** Before
   `suborg-tenancy` turns on in any environment, the refusal from
   [Deliver services from the per-environment records into their suborg namespaces](https://github.com/corekraft/kore/issues/1554)
   must be live. The refusal stops an apply that would change a Service's
   namespace while the old namespace still holds its resources or database
   claims. The local flag `service-namespace-move-guard` guards this move, and
   it stays off until its prerequisite runs. Do not turn it on for this ticket.
6. **Turn `suborg-tenancy` on in local, by its own decision.** Turning it on
   moves each Service's namespace from `<service>--local` to `canary`. A flag
   turns on only through `harness flag activate`, after a recorded live-run
   outcome for that flag and environment. This ticket does not turn it on.
7. **Record the local outcome.** After the move, a person records that each
   Service runs in its suborg namespace: `canary` for all three. The outcome
   closes nothing on merge, under
   [An outcome issue closes on recorded proof, not on merge](../decisions/0097-an-outcome-issue-closes-on-recorded-proof-not-on-merge.md).
8. **Emptying an old namespace needs its own decision.** The old namespaces
   `golden-path-example--local` and `delivery-probe--local` are not removed by
   this runbook. Emptying one is a separate act. It needs its own decision,
   recorded before a person or a command deletes anything. The refusal does
   not delete anything either.

After `suborg-tenancy` turns on, turning it off again is not a free rollback. The
refusal covers every namespace change, in either direction. Read
[Suborg is the namespace quota and trust boundary of its services](../domains/suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md)
before a rollback.

## Where the decision on a deletion comes in

A deletion is never part of a move step. It comes in only at the last step,
Emptying an old namespace. The decision must name the namespace, the Services in it, and what it deletes.
The person who makes it is the owner, under
[The owner keeps only money](../decisions/0222-the-owner-keeps-only-money.md),
or the factory's decision through the advisor, as that decision allows.

## Quota of `canary`

The organization record `infra/environments/local/organizations/canary.json`
sets the quota of the `canary` namespace. The three Services land in that
namespace once `suborg-tenancy` is on, so the quota must hold their pods.

The pod count comes from the workload chart rendered for each Service and from
the local PostgreSQL composition, with the values the local delivery passes:

| Pods                           | Count            | Source                                                                                       |
| ------------------------------ | ---------------- | -------------------------------------------------------------------------------------------- |
| Frontend of each Service       | 2 each, 6 in all | The HorizontalPodAutoscaler minimum of two                                                   |
| Bff of each Service            | 1 each, 3 in all | Sign-in makes the bff a single replica                                                       |
| Database of `undercurrent-db`  | 1                | The local composition runs one CloudNativePG instance, since service class instances are off |
| Rollout surge                  | 1                | The surge pod a rollout adds                                                                 |
| Total needed                   | 11               |                                                                                              |
| Headroom                       | 2                | Small, local and reversible                                                                  |
| Pods in the quota, old and new | 10 to 13         | `canary.json`                                                                                |

The other quantities of the quota are unchanged:

| Quantity        | Used by the rendered Services | Quota of `canary` |
| --------------- | ----------------------------- | ----------------- |
| CPU requests    | 900m (100m per container)     | 2 CPU             |
| Memory requests | none rendered                 | 4Gi, unchanged    |
| Storage         | 1Gi (`undercurrent-db`)       | 20Gi              |

The memory quota is left alone. The workload chart sets a CPU request only
while autoscaling is on, and it never sets a memory request. The namespace
LimitRange sets a maximum but no default request. Whether a pod without a
memory request is refused, or takes the whole memory quota, is not checked
here. Do not raise `requests.memory` to hide it. If a live check shows memory
binds, the memory request in the workload chart is a separate change that
needs its own ticket and decision.

## Checks owed to a person on local

This host runs no local cluster for the writer, so no check below ran in this
change. A person named by tenancy-lead runs them on the local cluster, and
records each result on the pull request before the merge when it can:

1. Read the live `canary` ResourceQuota, and the pods of the three Services and
   the database, and confirm the pod count is within 13.
2. Confirm that `golden-path-example.canary.kore.internal` and
   `delivery-probe.canary.kore.internal` resolve and are served on the local
   gateway.
3. Run the golden-path sign-in check with `KORE_SIGNIN_SERVICE=golden-path-example`,
   and confirm the Keycloak client's redirect URIs use the new host.
4. Confirm the memory question above: whether a pod without a memory request
   is admitted in `canary`.

## The flag

The flag `record-organization-host` retires once it is proven and activated in
local, under the rule that a feature or harness flag retires once it is proven
and activated in local. Until then, it stays on in local and off in `vps` and
`managed-example`. Nothing is turned on outside local.
