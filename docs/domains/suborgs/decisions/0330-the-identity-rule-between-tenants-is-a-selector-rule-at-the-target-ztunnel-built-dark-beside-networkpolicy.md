---
status: accepted
summary: The identity rule between tenants is one AuthorizationPolicy per service, selecting the service's pods, that is composed with the service and admits the owner's suborg, observability, the shared gateway, its grants and, for callers with no identity, the recorded no-identity ranges; it is built behind suborg-identity-rule, off everywhere, and whether a connection opened before the rule stays open is not settled.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0330: The identity rule between tenants is a selector rule at the target's ztunnel, built dark beside NetworkPolicy

Source: [Which layer decides access between enrolled workloads](https://github.com/corekraft/kore/issues/8220), decided by the owner-relay ruling in [Which layer decides access between enrolled workloads](https://github.com/corekraft/kore/issues/8220#issuecomment-7932332865).

Refines: [Isolate tenants by namespace in one shared cluster](0037-tenant-isolation-by-namespace.md). That record denies traffic between tenants by default. Istio authorization policy and Kubernetes network policy both deny it. It also refines [Derive identity from ServiceAccounts and layer authorization](../../identity/decisions/0007-workload-identity-and-layered-authorization.md). It also refines [Enforce workload identity natively before OPA](../../identity/decisions/0014-native-identity-before-opa.md). Both govern the caller check at the target.

Builds on [Share services by owner grant](0039-service-sharing-by-owner-grant.md), whose grant policy this rule composes with, and on [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md).

## Context

Today, NetworkPolicy alone admits a connection between two enrolled workloads. The owner accepted a rule that asks for both layers, in [Isolate tenants by namespace in one shared cluster](0037-tenant-isolation-by-namespace.md).

Two scratch cluster runs then tested the rule on a running Istio 1.31 ambient mesh.

- Run one cut new requests when their caller was not listed. It did not check whether those requests reused an open tunnel.
- The first run is [Scratch test result: the identity rule does not cut open connections](https://github.com/corekraft/kore/issues/8218#issuecomment-7932907433). A TCP connection that opened before the rule kept receiving responses. It kept receiving them after the rule removed its caller. It also kept receiving them after the rule excluded its caller.
- The second run is [Second scratch run: held connections and the identity rule](https://github.com/corekraft/kore/issues/8218#issuecomment-7933398845). Its selector case opened its connection after the rule. That connection was cut within about one second of the rule change.

The two runs do not disagree. Run two never applied a selector rule to a connection that opened before any rule existed. So no result contradicts the older connection that run one kept open. The known limit states both results. owner-relay (acting owner-main) approved the build and its known limit. The scratch tests do not show that the rule cuts every connection.

## Decision

- **One rule per service, rendered with the service.** Each service gets one ALLOW AuthorizationPolicy, named after the service and its grants (`<service>--grants`), that selects the service's pods by the `app.kubernetes.io/part-of` label. The Service composition creates the rule with the service. Nothing orders the rule before the service's pods, so a connection can be older than the rule. See the known limit. No rule covers a whole namespace.
- **One policy, not two beside each other.** The existing grant policy becomes the identity rule. With suborg-identity-rule on, it renders for every service, not only for a service with a grant from another suborg. It carries the platform callers as well as the grants. No second ALLOW policy shares the selector, so the two never union.
- **The callers the rule admits.** The rule admits the owner's own suborg and observability by namespace. It admits the shared gateway by principal, and the external gateway too when its feature is on. It admits each grantee by its ServiceAccount principal.
- **The callers with no mesh identity.** The rule admits them by address. The no-identity callers are the gateway on vps and managed-example and Prometheus. An allow rule matches a plaintext caller with no identity only by its source address.
- **The no-identity ranges.** Each range in `cluster.unenrolledCallers` of the environment overlay admits those callers. Each range carries `notPrincipals: ["*"]` in the same source, so it admits only a caller with no identity. The rule refuses an enrolled caller inside a range unless the rule lists that caller. A k3d overlay cannot list the ranges yet, so the flag stays off there.
- **The scratch cluster test ran this form with the pod range `10.42.0.0/16`.** An enrolled caller off the list got no response. An enrolled caller on the list got 200. A caller with no identity inside the range got 200. See [Scratch test of the `notPrincipals` fix](https://github.com/corekraft/kore/issues/8218#issuecomment-7934653111).
- **Preview namespaces and workloads with no Service record get no identity rule.** The grant step runs only for a Service record. A preview namespace (`<suborg>--preview`) and any workload with no Service record gets no `<service>--grants` policy. For those, only NetworkPolicy and the existing rules apply.
- **Off everywhere, and fail closed.** The flag `suborg-identity-rule` requires suborg-tenancy and suborg-network-policy. It is false in every overlay. With it on and no range on record, the Service composition refuses to render. The error names the flag and the field. With the flag off, the chart renders the same objects as before.
- **Ownership.** Identity and access owns the caller model: who may call a workload, from the grants that exist. Suborg tenancy renders the rule with the grants, composed with the existing grant policy and not beside it. Mesh and network security keeps the enrollment label and the proof of tunnel reuse, and decides no authorization. NetworkPolicy keeps unenrolled clients and egress.

## Known limit

The record does not settle whether a selector rule cuts a connection that opened before the rule. The two scratch runs do not contradict each other. Run two never applied a selector rule to a connection that opened before any rule existed. Its selector case did cut a connection that was open when the rule changed.

- Run one, [Scratch test result: the identity rule does not cut open connections](https://github.com/corekraft/kore/issues/8218#issuecomment-7932907433), observed two TCP connections held open from before the rule. It kept receiving 200 responses after the rule removed its caller. It kept receiving 200 responses after the rule excluded its caller. The same run cut new requests. It did not check whether those requests reused an open tunnel. The ticket does not record the selector of its rule, an ALLOW rule with one principal.
- Run two, [Second scratch run: held connections and the identity rule](https://github.com/corekraft/kore/issues/8218#issuecomment-7933398845), observed the held connection cut. The cut came within about one second of each rule change. It covered three cases. The selector case opened its connection after the rule. Two cases used a namespace policy, with the connection open before the rule and after it. ztunnel logged `closed because it's no longer allowed after a policy update` for each cut.
- A third run, [Scratch test of the `notPrincipals` fix](https://github.com/corekraft/kore/issues/8218#issuecomment-7934653111), used the rule's own form. It refused new requests on an HBONE tunnel open from before the rule. It did not test a held TCP connection.
- The research predicts the first run's result. [Research: how ztunnel re-checks held connections](https://github.com/corekraft/kore/issues/8218#issuecomment-7933045034) reads the ztunnel source. Its reading is that ztunnel checks a selector-scoped policy against each connection's old snapshot. So a connection that opened before the policy passes the re-check. The research did not test this.

The second run does not explain why the first run's held connections stayed open. The cause is a reading of the ztunnel source that no test proves. So a connection opened before a rule may stay open after the rule applies. A caller restart ends it. The first activation gate tests this on a scratch cluster before the flag turns on. owner-relay (acting owner-main) accepted this limit with the build.

**A grant admits the whole namespace of the grantee.** The Service composition's grant NetworkPolicy, `<service>--grant--<namespace>--<serviceaccount>`, selects the service's pods. It admits every pod of the grantee's namespace, because its source selects the namespace and no pod. So a caller with no identity in that namespace, at an address inside a recorded range, passes the grant.

When the grantee is a suborg and suborg-network-policy is on, the Organization composition's suborg egress policy blocks that call today. It excludes the pod and service ranges from external egress. That policy renders only for a suborg with a parent. A root organization grantee has no such policy, so it does not block that call. The identity rule does not stop the call. A change to that egress policy would let the call through.

## Activation gate

The flag stays off until each of these holds, in this order:

1. Before activation, a scratch cluster test uses the selector rule that the chart renders. The test shows four steps in order. First, a connection opens with no rule. Then the rule applies. The test records that the old connection stays open before the restart. Then the caller restarts, and the access ends.
2. Before activation, with the no-identity ranges on record, a test refuses two callers of a different tenant. The first caller has a mesh identity. The second caller has none.
3. When the flag turns on, an existing workload gets its rule at the next sync. Each caller that holds a connection open to it restarts once. A workload created after the flag is on gets its rule with its creation. Nothing orders the rule before the pods, so this does not prove that no connection is older than the rule.
4. A proof on the real CNI passes before any suborg flag turns on.

This build turns on no suborg flag. The live proof is not part of the build.

## Consequences

- A missed caller breaks a working flow once the flag is on. Check the no-identity ranges and the grant list first.
- An address range admits every address in it, but only a caller with no identity. An enrolled workload in the range gets a refusal unless the rule lists it. A range for Prometheus or a gateway admits every pod in that range that has no identity.
- To revert, keep the flag off and remove the rule in the same change.
- Egress to addresses stays on NetworkPolicy ([An app declares the destinations it may reach, and NetworkPolicy enforces them](0255-an-app-declares-the-destinations-it-may-reach-and-networkpolicy-enforces-them.md)).
