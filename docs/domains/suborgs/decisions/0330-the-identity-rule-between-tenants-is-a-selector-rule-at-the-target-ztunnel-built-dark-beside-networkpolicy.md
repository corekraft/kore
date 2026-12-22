---
status: accepted
summary: The identity rule between tenants is one AuthorizationPolicy per service, selecting the service's pods, that is composed with the service and admits the owner's suborg, observability, the shared gateway, its grants and the recorded no-identity ranges; it is built behind suborg-identity-rule, off everywhere, and a connection opened before the rule stays open until a caller restart.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0330: The identity rule between tenants is a selector rule at the target's ztunnel, built dark beside NetworkPolicy

Source: [Which layer decides access between enrolled workloads](https://github.com/corekraft/kore/issues/8220), decided by the owner-relay ruling in [Which layer decides access between enrolled workloads](https://github.com/corekraft/kore/issues/8220#issuecomment-7932332865).

Refines: [Isolate tenants by namespace in one shared cluster](0037-tenant-isolation-by-namespace.md), whose traffic between tenants is denied by default by both Istio authorization policy and Kubernetes network policy; [Derive identity from ServiceAccounts and layer authorization](../../identity/decisions/0007-workload-identity-and-layered-authorization.md) and [Enforce workload identity natively before OPA](../../identity/decisions/0014-native-identity-before-opa.md), for the caller check at the target.

Builds on [Share services by owner grant](0039-service-sharing-by-owner-grant.md), whose grant policy this rule composes with, and on [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md).

## Context

A connection between two enrolled workloads is admitted by NetworkPolicy alone today. The rule that the owner accepted in [Isolate tenants by namespace in one shared cluster](0037-tenant-isolation-by-namespace.md) asks for both layers. The scratch cluster test in [The identity rule does not cut open connections](https://github.com/corekraft/kore/issues/8218#issuecomment-7932907433) showed what an identity rule does and does not cut on a running Istio 1.31 ambient mesh:

- A new request on a tunnel that was already open is cut when its caller is not listed.
- A TCP connection that was open before the rule targeted the workload keeps receiving responses after its caller is removed, and after the rule excludes that caller.

The second result is the known limit below. owner-relay (acting owner-main) approved the build with that limit stated. The scratch test does not show that the rule cuts every connection.

## Decision

- **One rule per service, rendered with the service.** Each service gets one ALLOW AuthorizationPolicy, named after the service and its grants (`<service>--grants`), that selects the service's pods by the `app.kubernetes.io/part-of` label. The rule is composed in the Service composition when the service is created, so no connection is older than the rule. No rule covers a whole namespace.
- **One policy, not two beside each other.** The existing grant policy becomes the identity rule. With suborg-identity-rule on it renders for every service, not only for a service with a grant from another suborg, and it carries the platform callers as well as the grants. No second ALLOW policy is added on the same selector, so the two never union.
- **The callers the rule admits:** the owner's own suborg and observability by namespace; the shared gateway by principal, and the external gateway too when its feature is on; each grantee by its ServiceAccount principal; and the callers with no mesh identity by address. The no-identity callers are the gateway on vps and managed-example and Prometheus. An allow rule matches a plaintext caller with no identity only by its source address, so these callers are admitted by the ranges recorded in `cluster.unenrolledCallers` of the environment overlay. A k3d overlay cannot record them yet, so the flag stays off there.
- **Off everywhere, and fail closed.** The flag `suborg-identity-rule` requires suborg-tenancy and suborg-network-policy. It is false in every overlay. With it on and no range recorded, the Service composition refuses to render and names the flag and the field. With it off the rendered objects are unchanged.
- **Ownership.** Identity and access owns the caller model: who may call a workload, from the grants that exist. Suborg tenancy renders the rule with the grants, composed with the existing grant policy and not beside it. Mesh and network security keeps the enrollment label and the proof of tunnel reuse, and decides no authorization. NetworkPolicy keeps unenrolled clients and egress.

## Known limit

A connection that opens before any rule targets the workload stays open after the first rule applies. A caller restart ends it. Only the first rule on a workload has this effect; a rule that is created with its workload has no such connection. The cause is a reading of the ztunnel source that no test proves. owner-relay (acting owner-main) accepted this limit with the build.

## Activation gate

The flag stays off until each of these holds, in this order:

1. Before activation, a test shows these steps on a scratch cluster: a connection opens with no rule, the first rule applies, the caller restarts, and the access ends.
2. When the flag turns on, an existing workload gets its rule at the next sync, and each caller that holds a connection open to it restarts once. A workload created after the flag is on gets its rule with its creation, so no connection is older than the rule.
3. A proof on the real CNI passes before any suborg flag turns on.

No suborg flag is turned on by the build. The live proof is not part of the build.

## Consequences

- A missed caller breaks a working flow once the flag is on. The no-identity ranges and the grant list are the places to check first.
- An address range admits every address in it. A range recorded for Prometheus or a gateway admits all pods in that range.
- Revert is the way back: the flag stays off, and the rule is removed with the change.
- Egress to addresses stays on NetworkPolicy ([An app declares the destinations it may reach, and NetworkPolicy enforces them](0255-an-app-declares-the-destinations-it-may-reach-and-networkpolicy-enforces-them.md)).
