---
status: accepted
summary: A service attaches to the platform Gateways through a ListenerSet and a route in its own suborg namespace, rendered from its record; hostnames are claimed in the record, first merged wins and exclusive, checked by validation and the judge, by the Gateway's own listener match and conflict rule, and by a Gatekeeper constraint that reads claims from the Service object, with a reserved-name file the owner reviews.
date: 2026-11-30
last-verified: 2026-12-10
---

# ADR 0159: Services attach to the platform Gateways through ListenerSets and hostname claims

Source: [issue #1482](https://github.com/corekraft/kore/issues/1482), under the platform v1 interview record [#1478](https://github.com/corekraft/kore/issues/1478) (decision 9, decision 13 and the naming section).

Refines: [ADR 0133](0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md) (charts own routes only), [ADR 0134](0134-the-shared-gateway-admits-routes-only-from-platform-labelled-namespaces.md) (the namespace label), [ADR 0042](../../names-certificates/decisions/0042-organization-domains-by-delegation.md) (one owner per hostname, inside the organization's zone).

## Status

Accepted on 2026-11-30 by the owner on [issue #2551](https://github.com/corekraft/kore/issues/2551), as written, and confirmed on 2026-12-02. Proposed 2026-11-20.

## Context

The record says hostnames are claimed by applications and the platform serves them, with no human approval: the first claim wins, a claim is exclusive, and some names are reserved. The golden-path chart renders, per service, its own Gateway, Certificate and route in the service namespace, and a host outside the domain keeps that Gateway. On vps a per-service Gateway is a second proxy with no address.

The only enforcement today is the `platform-hostname-ownership` Gatekeeper constraint: `dryrun`, `HTTPRoute` only, a duplicate check that reads the Gatekeeper cache (two routes applied at once can both pass), and a rule that every host sits inside the owning organization's zone, which refuses the record's `login.example.com`. Gatekeeper's webhook defaults to `failurePolicy: Ignore`, and the repository does not change it, so a Gatekeeper outage admits everything.

Gateway API 1.7.0, which the platform pins, has `ListenerSet` in its standard channel and `kore-gateway-api` already installs the CRD. agentgateway v1.7.0 implements it: when two listeners claim one hostname the older wins and the later is rejected, and a Gateway admits ListenerSets only from the namespaces its `allowedListeners` names.

## Decision

- **A ListenerSet replaces the per-service Gateway.** The workload chart renders, per service, one `HTTPRoute`, and per public name of each `gateway: external` service (its claimed names, or its default public name when its record lists none) one ListenerSet listener and one Certificate, all in the suborg namespace. The Organization composition renders the suborg's internal wildcard ListenerSet and wildcard Certificate. Each Gateway's `allowedListeners` admits only namespaces carrying `platform.kore.dev/shared-gateway`, and a ListenerSet listener admits routes from its own namespace only. Platform names (registry, databases, telemetry, portal, Keycloak, Argo CD) stay listeners on the Gateway objects, because bootstrap needs them before Crossplane exists. The external Gateway has no wildcard listener: a route can attach only to a name its record opted into.
- **ADR 0133 changes.** Charts own routes and the ListenerSets for their own names; the platform owns the Gateway objects and the platform names.
- **Route attachment.** One `HTTPRoute` per service. It parents on the internal Gateway and on the suborg's internal ListenerSet, and, when the record says `gateway: external`, on the ListenerSet of each public name. It never parents on the external Gateway directly, since a Gateway parent does not attach to a ListenerSet listener. A route attaches only where a listener's hostname matches one of its own, so it needs no per-Gateway copy.
- **Names.** Every service always has its internal name `<service>.<suborg>.<internalDomain>`. The default public name `<service>.<suborg>.<domain>` exists only for `gateway: external` and only when the record lists no hostnames; a `hostnames` list replaces the default public name, never the internal one, and may hold several names.
- **A claim is a name in `hostnames`.** The list holds lowercase FQDNs. A name inside the claimant's own suborg zone needs no claim. A name directly under the platform domain (`login.example.com`) is a claim: the first merged wins and holds it exclusively. Refused: wildcards, the apex, IP literals, punycode in v1, a label equal to an existing or reserved suborg name, and, in the other direction, a new suborg named like a held claim. A name inside another suborg's zone is refused. A suborg flagged `sandbox` may not claim outside its own zone, so an experiment cannot squat a real name. Deleting a record or tearing down a suborg frees its claims at once. Names under another domain are decided in [ADR 0157](../../names-certificates/decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md).
- **Reserved names** live in one schema-checked data file the owner reviews: `internal`, `www`, `mail`, `smtp`, `imap`, `autodiscover`, `ns1`, `ns2`, `acme`, `platform`, `kore`, and every name the app-model decision reserves for suborgs. `kore validate` and the cluster read the same file.
- **Layers, with the fail-closed ones first.** (1) `kore validate` and the judge precheck read every record in every suborg and refuse a duplicate, reserved or malformed claim; the check runs against the merge result at merge time, a pull request that touches `hostnames` must be up to date with main, and merge order on main is the claim order. (2) The Gateway's listener match: no external listener exists for a name no record opted in. (3) The data plane's older-listener-wins rule rejects a later listener for a held name. (4) The Gatekeeper constraint is the cluster-side detector and backstop.
- **What Gatekeeper reads.** Claims come from the Service object's `spec.hostnames`, synced by `kore-policy-sync` as the Organization's zone is today; reserved names come from one synced ConfigMap built from the file above. The constraint checks that every hostname on every hostname-carrying kind (`HTTPRoute`, `TLSRoute`, `GRPCRoute`, `ListenerSet`, a Certificate's `dnsNames`) in a suborg namespace is inside the suborg's two zones or listed by a Service of the same suborg, and not listed by a Service of another suborg. The owner granularity is the suborg, not the service, because the suborg is the trust boundary (the app-model decision: siblings can read each other's Secrets). It starts in `dryrun` and is promoted by ADR 0072.
- **Dark rollout.** One flag, `service-listener-sets`, false in every overlay, needs `platform-shared-gateway`; `platform-hostname-ownership` needs it too, and still needs `platform-organization-service-apis`. With it off the chart renders today's per-service Gateway path. The contract step that deletes that branch of `ingress.yaml`, ADR 0134's reference-namespace special cases and the foreign-host fallback waits for the soak, and for one recorded live outcome of `external-gateway`.
- **Failing fast.** `kore platform status` and the readiness checks show, per hostname, the chain: claim recorded, ListenerSet accepted (not the loser of a conflict), Certificate Ready with its issuer, DNS record present and answering. They name the first broken link and its remedy; a lost conflict names the suborg that holds the name.

## Consequences

- Hostnames never need a human approval, so the reserved-name file is the one reviewed control: a pull request that edits it is a human-reviewed change.
- Admission is not the only enforcement and is not fail closed on a Gatekeeper outage: layers 1 to 3 are. The owner accepted this on 2026-11-20 as a recorded exception to fail closed, for hostnames only: the Gatekeeper chart default `Ignore` stays and the global webhook is not set to `Fail`, because on one node `Fail` would block all admission whenever Gatekeeper is down. AGENTS.md says fail closed and ADR 0004 is a fail-closed gate, so the numbering ticket records the exception beside them.
- A suborg that opts one service into the external Gateway exposes only that service's public names: its claimed names, or its default public name when its record lists none. The [amendment of 2026-12-07](#amendment-2026-12-07-default-public-names-and-internal-claims) restates this rule.
- An app that creates its own ListenerSet could squat a name by being older than the legitimate one: the suborg's Argo CD project allows only the Kore repository as a source and no app repository holds manifests, so only the platform workload chart renders a ListenerSet. The Gatekeeper constraint is the detector if that ever fails.
- ADR 0042's rule that every host sits inside the organization's own zone no longer holds for names directly under the platform domain.
- The `sandbox` attribute on a suborg is a field of the Organization API, added by a ticket of this concept and tied to the app model's sandbox suborgs; the owner accepted it on 2026-11-20.

## Amendment, 2026-12-07: default public names and internal claims

The owner approved option A of [Decision: (a) Does an external service's default public name get a ListenerSet listener? (b) What does a listed claim on a gateway: internal record do?](https://github.com/corekraft/kore/issues/3109) on 2026-12-03, and option E on 2026-12-06. The advisor recorded both answers on that issue. This amendment writes them into this ADR.

- **Decision sentence.** The chart renders one ListenerSet listener and one Certificate for each public name of each `gateway: external` service, all in the suborg namespace. A public name is a claimed name, or the default public name `<service>.<suborg>.<domain>` when the record lists no hostnames. The Decision sentence before this amendment named claimed names only.
- **Namespace.** The ListenerSets sit in the suborg namespace, which the chart reads from the internal ListenerSet's namespace. The external Certificates sit in the release namespace. With the flag on, the chart refuses to render unless the release namespace is that suborg namespace, so the Certificates and their Secrets share the ListenerSets' namespace. Before this amendment the chart rendered them in the release namespace, which the delivery sets to the service's own environment namespace while the suborg layout is off.
- **Exposure.** A suborg serves names on the external Gateway only through the public names of its `gateway: external` services. The external Gateway keeps no wildcard listener.
- **Internal claims.** Where an environment declares an external Gateway, `kore validate` refuses a `gateway: internal` record that lists a name under the platform domain. The remedy is `gateway: external`. An environment with no external Gateway keeps its behaviour, since its internal domain is the platform domain and nothing can expose such a name there. The refusal exists on main already, and this amendment records it. No tracked service record lists a name that it refuses.
- **Certificates.** The [amendment of 2026-12-10](#amendment-2026-12-10-certificates-for-own-zone-public-names) replaces this bullet.
- **Route parents.** The route's parents are now the internal Gateway, the suborg's internal ListenerSet and each public name's ListenerSet, as the Route attachment bullet says. The external Gateway is not a direct parent, because a Gateway parent does not attach to a ListenerSet listener.
- **Still open.** This amendment does not change the sign-in host. A ListenerSet listener admits routes from its own namespace only, so a route and its ListenerSets must share a namespace. No delivery provides that yet: the golden-path delivery still deploys each service to its own environment namespace, so the chart refuses to render with the flag on until a delivery puts the service in its suborg namespace. The flag also does not yet require `suborg-tenancy`, which the Organization composition needs to render the internal ListenerSet. The [agentgateway listener probe](../../../operations/agentgateway-listener-probe.md) covers only a TLS passthrough route in one namespace, so it does not prove this chart's HTTPRoutes attach. The golden-path delivery also does not pass `features.service-listener-sets` to the workload chart, nor `ingress.names`, `ingress.gateway`, `ingress.internalGateway`, `ingress.externalGateway` or `ingress.internalListenerSet`, so turning the platform flag on changes no service render. Activation waits for that wiring, which [Delivery: pass service-listener-sets and its ingress values to the workload chart](https://github.com/corekraft/kore/issues/3826) tracks. Activation of `service-listener-sets` needs a recorded live-run outcome showing that each HTTPRoute the chart renders is accepted by its ListenerSet parents, and that each public name's listener resolves its Secret, with its Certificate Ready.

## Amendment, 2026-12-08: a listener on the shared Gateway for each declared suborg

Source: [the way-in ruling](https://github.com/corekraft/kore/issues/3481#issuecomment-7502650402) of [Plan 21: Undercurrent, the canary tenant](https://github.com/corekraft/kore/issues/3481). The ticket is [Name serving: a listener on the shared Gateway for each declared suborg, behind suborg-gateway-listeners](https://github.com/corekraft/kore/issues/3853).

- **Decision sentence.** While `suborg-gateway-listeners` is on and `service-listener-sets` is off, `kore-gateway` has one listener for each suborg name. The listener for a name is `https-suborg-<name>`.
- **Hostname and Secret.** The listener serves `*.<name>.<suborgListeners.domain>` on the HTTPS port. It uses the Secret `suborg-listener-<name>-tls` in mode `Terminate`.
- **Route admission.** The listener admits routes from namespaces that carry both `platform.kore.dev/shared-gateway: "true"` and `platform.kore.dev/organization: <name>`. The other listeners do not check the organization label.
- **Temporary step.** While `service-listener-sets` is off, these listeners are the way in for a suborg wildcard. When `service-listener-sets` is on, the suborg's internal ListenerSet in the Decision section serves the suborg's internal wildcard instead.
- **Removal.** Turning `service-listener-sets` on removes these listeners. The cleanup of the flag goes with that activation.
- **No overlap.** The listeners render only while `service-listener-sets` is off. A suborg wildcard never has both a Gateway listener and a ListenerSet.
- **Certificate.** The platform certificate chart renders one wildcard Certificate for each name. The ticket is [Names and certificates: a wildcard certificate for each declared suborg on the shared Gateway, behind suborg-gateway-listeners](https://github.com/corekraft/kore/issues/3852).

## Amendment, 2026-12-10: certificates for own-zone public names

The advisor decided this on [Names and certificates: certificates for the default and own-zone public names of an external service](https://github.com/corekraft/kore/issues/3809). It replaces the Certificates bullet of the amendment of 2026-12-07.

- **Path.** Each public name of a `gateway: external` service that ends with `.<suborg>.<domain>` gets one Certificate in the suborg namespace. cert-manager solves it with DNS-01. The issuer is the `issuer` of `gateways.external`.
- **Other names.** Claimed names and names under other domains stay on HTTP-01.
- **Transparency log.** The log shows each such service name. The public DNS shows the same name.
- **Why.** One Certificate for each public name in the suborg namespace needs no cross-namespace Secret and no copied wildcard key. DNS-01 can be Ready before a public A record exists. Both outweigh the wildcard's keeping service names out of certificate transparency, which this amendment gives up.

## Amendment, 2026-12-10: the platform namespace routes to the shared Gateway when the domains are equal

The change is [Route a platform app to the listener https-platform when the internal and platform domains are equal](https://github.com/corekraft/kore/issues/4459). It is an exception to the route attachment of the Decision.

- **Exception.** While `service-listener-sets` is on and the internal domain equals the platform domain, a service of the organization `platform` parents its route on the `https-platform` listener of the internal Gateway alone. It has no ListenerSet parent for its suborg.
- **Why.** With equal domains the chart creates no ListenerSet `internal` in the namespace `platform`. Its names `<service>.platform.<internalDomain>` then match only the shared Gateway's `https-platform` listener, whose hostname is `*.platform.<platformDomain>`.
- **Other cases.** Other organizations, and the namespace `platform` while the domains differ, keep the parents of the Decision.

## Amendment, 2026-12-12: a static wildcard listener on the external Gateway

Proposed on [Record the public name decisions for nonprod and prod](https://github.com/corekraft/kore/issues/5162) by the names lead. The owner has not accepted it yet.

- **Decision sentence.** The Decision of this ADR says the external Gateway has no wildcard listener. On kore-nonprod and kore-prod, while `external-gateway-static-listener` is on, it has one static HTTPS listener for `*.platform.<platform domain>`. That listener is a second way to attach, beside the ListenerSet of the Decision. It needs no `service-listener-sets`.
- **Admission.** The listener admits routes only from namespaces labelled `platform.kore.dev/shared-gateway`.
- **Layers.** While the static listener is on, layer 2 of the Decision does not hold for a name under the platform domain. The listener matches every such name. Layer 1, the check in validation and the judge, still applies to each claim. Layer 4, the Gatekeeper constraint, is the detector. It starts in `dryrun`, as the Decision says.
