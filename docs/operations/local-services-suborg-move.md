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

Two effects follow from the record change, and they do not wait on a flag:

- The ingress host of each changed Service becomes `<service>.canary.kore.internal`
  on the next sync. The Keycloak client's redirect URI follows the host.
- The golden-path sign-in target reads the organization from the Service
  record, so its host matches the ingress host. Before this change it built the
  host from the platform organization, which no longer serves the changed Services.

The namespace of each Service does not change while
`suborg-tenancy` is off. Each Service stays in `<service>--local`.

## Order of the steps

1. **Merge the record change.** A person merges the pull request, and the
   judge lands it. Argo CD applies the new ingress hosts on the next sync.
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
namespace once `suborg-tenancy` is on, so their rendered requests are summed
against it.

The sum comes from the golden-path workload chart rendered for each Service,
with the values the local delivery passes: autoscaling on, sign-in on, the
Service's ingress host, and the Service's database list. The frontend
Deployment runs its HorizontalPodAutoscaler minimum of two pods. The bff
Deployment runs one pod, because sign-in makes it a single replica. Each
container requests 100m of CPU.

| Quantity                 | Each Service  | Three Services          | Quota of `canary` | Margin |
| ------------------------ | ------------- | ----------------------- | ----------------- | ------ |
| Pods                     | 3             | 9                       | 10                | 1      |
| CPU requests             | 300m          | 900m                    | 2 CPU             | 1100m  |
| Memory requests          | none rendered | none rendered           | 4Gi               | 4Gi    |
| Storage (database claim) | 0             | 1Gi (`undercurrent-db`) | 20Gi              | 19Gi   |

The sum does not exceed the quota, so the quota is not raised.

Two points are not covered by the sum:

- The PostgreSQL pods of `undercurrent-db` come from a platform composition
  that this repository does not render. If the database runs one pod, the
  namespace holds 10 pods, which equals the quota. A second pod would exceed it.
- The workload chart requests no memory, while the quota sets `requests.memory`.
  Kubernetes refuses a pod that has no memory request under such a quota, unless
  a default supplies one. Confirm the default before `suborg-tenancy` turns on.
