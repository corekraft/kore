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

This change adds no flag. It uses the flag `record-organization-host`, which
the merged pull request added. This change sets the flag off in every overlay,
`local` included, until the activation turns it on in local. `vps` and
`managed-example` stay off. Both records list only `local`, so the move acts in
local alone, and the records of other environments do not change. The flag gates two things, and not the record name:

- The ingress host of each Service. On, the host takes the Service record's
  organization, so `golden-path-example` and `delivery-probe` become
  `<service>.canary.kore.internal`. Off, every host takes the platform
  organization. The Keycloak client's redirect URI follows the host.
- The golden-path sign-in target. On, it reads the organization from the
  Service record, so its host matches the ingress host. Off, it builds the host
  from the platform organization.

The record name is never gated. A Service record keeps `canary` whatever the
flag says, because a platform record is refused by the code.

With the flag off, the sign-in target and the ingress hosts name the platform
organization, and no Service's namespace moves, since `suborg-tenancy` is off.
While the flag is off in local, `undercurrent` moves from its canary host,
`undercurrent.canary.kore.internal`, to its platform host,
`undercurrent.platform.kore.internal`. That move is accepted until the
activation turns the flag on in local, which restores the canary host.

The namespace of each Service does not change while
`suborg-tenancy` is off. Each Service stays in `<service>--local`.

## Order of the steps

1. **Merge the change.** The judge lands the pull request. The flag is off in
   local, so Argo CD applies the platform hosts on the next sync, and
   `undercurrent` moves to its platform host until the activation.
2. **Let Argo CD apply, and do not remove objects by hand.** Argo CD
   self-heal restores any object that a person removes while the old delivery
   is still applied. Change the record, then wait for the sync. Remove nothing.
3. **Check the sign-in target.** A person runs the golden-path sign-in check
   with `KORE_SIGNIN_SERVICE=golden-path-example` and records the result. With
   the flag off, the check calls `golden-path-example.platform.kore.internal`.
   Once the activation turns the flag on in local, the check reads the
   organization from the record and calls `golden-path-example.canary.kore.internal`.
4. **Check the names resolve.** Step B2 checks that
   `golden-path-example.canary.kore.internal` resolves, and step B3 checks the
   gateway answer for it. Step B1 reads the host of `delivery-probe`; no step
   checks that name's resolution or gateway answer. The suborg zone of `canary`
   is `canary.kore.internal`, from the organization record.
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
| Pods in the quota, old and new | 10 to 13         | `canary.json`. The old value, 10, is read from the diff; no command reads it.                |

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

## Local live check, in order

Run these commands on the local host, in order. Each read names its context,
`k3d-kore-local`. None of them changes the cluster. Each step gives the result
it must show. Part A runs with the flag change, which is [feat(suborgs): gate the record organization host behind a local flag](https://github.com/corekraft/kore/pull/5015). Part
B runs after the records and the quota, which are [feat(suborgs): name canary for the two local Services and raise its pod quota](https://github.com/corekraft/kore/pull/5084), have merged.

### Part A: the flag change, with the records as they are

A1. Check the flag values in the overlays:

    grep -n '"record-organization-host"' infra/environments/local/environment.yaml infra/environments/vps/environment.yaml infra/environments/managed-example/environment.yaml

Expected: local shows `false`; vps and managed-example show `false`.

A2. Check the chart renders with the flag, using the integration specs:

    cd tools/kore && ./node_modules/.bin/vitest run --config vitest.integration.config.ts integration/config/golden-path-signin-chart.spec.ts integration/config/service-registrations.spec.ts

Expected: every test in both files passes, with no failed test.

A3. Read the host of every route:

    kubectl --context k3d-kore-local get httproutes.gateway.networking.k8s.io -A -o jsonpath='{range .items[*]}{.metadata.namespace}/{.metadata.name} {.spec.hostnames}{"\n"}{end}'

Expected: with the flag off, `undercurrent` is on `undercurrent.platform.kore.internal`,
which is the move this change accepts, and `golden-path-example` and
`delivery-probe` are on `<service>.platform.kore.internal`.

A4. Run the golden-path sign-in check on local:

    KORE_SIGNIN_SERVICE=golden-path-example npm --prefix tools/kore run test:live:golden-path-signin

Expected: the check passes both assertions, `signed-in call succeeds` and
`request with no sign-in is refused`.

### Part B: the records and the canary quota, after [feat(suborgs): name canary for the two local Services and raise its pod quota](https://github.com/corekraft/kore/pull/5084) merges

Steps B2 to B5 cover `golden-path-example` only. No step reads a service's
namespace, because the move to the canary namespace needs `suborg-tenancy`,
which is off.

B1. Read the hosts of every route:

    kubectl --context k3d-kore-local get httproutes.gateway.networking.k8s.io -A -o jsonpath='{range .items[*]}{.metadata.namespace}/{.metadata.name} {.spec.hostnames}{"\n"}{end}'

Expected: `golden-path-example` and `delivery-probe` are on
`<service>.canary.kore.internal`, and `undercurrent` is on
`undercurrent.canary.kore.internal`. Part B needs the flag on in local. The activation turns it on after the local
live check, so Part B runs after that activation. The copy steps below check the
overlay offline. Steps B1 to B6 read the live cluster, and Argo CD sets the
cluster from git, so only the activation changes the cluster; no copy does.

B2. Check the name resolves through the platform DNS:

    dig @127.0.0.1 -p 1053 +short golden-path-example.canary.kore.internal

Expected: an address. `NXDOMAIN` or an empty answer is a failure.

B3. Check the Service answers on the gateway:

    curl -sk --resolve golden-path-example.canary.kore.internal:443:127.0.0.1 -o /dev/null -w '%{http_code} %{redirect_url}\n' https://golden-path-example.canary.kore.internal/oauth2/authorization/golden-path

Expected: `302`, then a redirect URL whose path contains `/realms/platform/`.

B4. Check the sign-in redirect URI of the client:

    kubectl --context k3d-kore-local get client.openidclient.keycloak.m.crossplane.io golden-path-golden-path-example -o jsonpath='{.spec.forProvider.validRedirectUris}{"\n"}'

Expected: `["https://golden-path-example.canary.kore.internal/login/oauth2/code/golden-path"]`.

B5. Run the golden-path sign-in check on the canary host:

    KORE_SIGNIN_SERVICE=golden-path-example npm --prefix tools/kore run test:live:golden-path-signin

Expected: both assertions pass, as in A4.

B6. Read the canary pod quota. This works only once `suborg-tenancy` is on,
because the canary namespace is created by the suborg composition:

    kubectl --context k3d-kore-local get resourcequota suborg-quota -n canary -o jsonpath='{.spec.hard.pods}{"\n"}'

Expected while `suborg-tenancy` is off: `NotFound`. Expected once it is on:
`13`. Until then, the memory admission question in this runbook stays open,
because no pod runs in the canary namespace to test it.

## Throwaway copy of the local overlay

These steps check the local overlay with the flag on, offline. They change
neither the committed overlay nor the cluster, and they need no cluster.

C1. Make the copy of the parts of the repository that the checks read:

    THROW=$(mktemp -d) && mkdir -p "$THROW/infra" "$THROW/docs" && cp -r infra/. "$THROW/infra/" && cp -r apps "$THROW/apps" && cp -r docs/decisions "$THROW/docs/decisions"

Expected: the command exits 0, and `ls "$THROW/infra/environments/local/environment.yaml"` prints that path.

C2. Turn the flag on in the copy only:

    sed -i 's/"record-organization-host": false,/"record-organization-host": true,/' "$THROW/infra/environments/local/environment.yaml"

Expected: `grep -n '"record-organization-host"' "$THROW/infra/environments/local/environment.yaml"` prints `true`, and `grep -n '"record-organization-host"' infra/environments/local/environment.yaml` still prints `false`.

C3. Run the overlay check against the copy:

    cd tools/kore && KORE_ROOT="$THROW" ./node_modules/.bin/vitest run --config vitest.integration.config.ts integration/config/service-registrations.spec.ts -t "holds record-organization-host off"

Expected: the check fails with an assertion that the flag is `true`. That failure shows the copy was read and holds the flag on. A pass would mean the copy was not read.

C4. Delete the copy:

    cd ../.. && rm -rf "$THROW"

Expected: `ls "$THROW"` reports that no such file or directory exists.

## The flag

The flag `record-organization-host` is off in every overlay in this change. It
stays off in local until the activation turns it on there, after the local live
check. It retires once it is proven and activated in local, under the rule that
a feature or harness flag retires once it is proven and activated in local.
Nothing is turned on outside local.
