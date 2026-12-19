---
status: active
summary: Name serving runs the platform Gateway on agentgateway, with its class change and its ordered rollback, serves each delivered service at its default host, and audits that every hostname has one owner inside its organization's zones. Once "The platform owns the Gateway, its listeners and its certificate; charts own routes only", "The shared Gateway admits routes only from platform-labelled namespaces", "The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes", "Services attach to the platform Gateways through ListenerSets and hostname claims" and "vps has an internal Gateway on the tailnet and an external Gateway on public 443" are decided, it also serves the shared Gateway, the database listener, each suborg's ListenerSets and hostname claims, and the internal and external Gateways on vps. It owns the release of the Gateway certificate, which the `kore-local-tls` release renders, and of the listener certificates; Names and certificates owns the issuers that sign them. It never answers DNS, publishes a host port or enrolls a pod in the mesh.
last-verified: 2026-11-29
owns:
  [
    "docs/domains/name-serving/**",
    "docs/operations/agentgateway-listener-probe.md",
    "infra/charts/platform-config/templates/gateway.yaml",
    "infra/charts/platform-config/templates/gateway-service.yaml",
    "infra/charts/platform-config/templates/gateway-external.yaml",
    "infra/charts/platform-config/templates/gateway-external-limits.yaml",
    "infra/charts/platform-config/templates/gateway-proxy-budget.yaml",
    "infra/charts/platform-certificate/Chart.yaml",
    "infra/charts/platform-certificate/templates/certificate.yaml",
    "infra/charts/platform-certificate/templates/suborg-listeners.yaml",
    "infra/charts/platform-public-certificate/**",
    "tools/kore/integration/platform/acme-one-certificate-render.spec.ts",
    "infra/charts/golden-path-workload/templates/ingress.yaml",
    "infra/charts/platform-apis/templates/suborg-listener-set-rbac.yaml",
    "infra/charts/kore-hostname-ownership/**",
    "infra/charts/kore-hostname-ownership-templates/**",
    "infra/charts/kore-hostname-ownership-listener-sets/**",
    "infra/charts/kore-hostname-ownership-listener-sets-templates/**",
    "infra/catalog/reserved-hostnames.json",
    "infra/catalog/schemas/reserved-hostnames.schema.json",
    "infra/environments/*/values/agentgateway.yaml",
    "infra/environments/*/values/mirror/agentgateway.yaml",
    "infra/policies/gatekeeper/tests/hostnameownership.yaml",
    "infra/policies/gatekeeper/tests/objects/host-*.yaml",
    "tools/kore/scripts/agentgateway-listener-probe.sh",
    "tools/kore/scripts/agentgateway-live-proof.sh",
    "tools/kore/src/config/gateways*",
    "tools/kore/src/config/external-gateway-data*",
    "tools/kore/src/config/hostname-check*",
    "tools/kore/src/config/hostname-claims*",
    "tools/kore/src/config/reserved-hostnames*",
    "tools/kore/src/config/platform-domain-listener-set.spec.ts",
    "tools/kore/src/platform/gateway-class-change*",
    "tools/kore/src/platform/helm-shared-gateway.spec.ts",
    "tools/kore/src/platform/enrollment-shared-gateway-route.spec.ts",
    "tools/kore/src/platform/ingress-*",
    "tools/kore/src/platform/agentgateway-fixtures.ts",
    "tools/kore/src/platform/platform.agentgateway-install.spec.ts",
    "tools/kore/src/platform/readiness-gateway*",
    "tools/kore/src/runtime/agentgateway-listener-probe-script.spec.ts",
    "tools/kore/src/runtime/agentgateway-live-proof-script.spec.ts",
    "tools/kore/src/testing/gateway-flags-off.fixtures*",
    "tools/harness/src/judge/hostname-claims*",
    "tools/harness/src/judge/precheck-hostnames.spec.ts",
    "tools/harness/integration/judge-hostname-claims.spec.ts",
    "tools/kore/integration/cli-validate-hostnames.spec.ts",
    "tools/kore/integration/config/config-gateways.spec.ts",
    "tools/kore/integration/config/external-gateway-data.spec.ts",
    "tools/kore/integration/config/external-gateway-limits-flag.spec.ts",
    "tools/kore/integration/config/gateway-proxy-defaults-flag.spec.ts",
    "tools/kore/integration/config/service-listener-sets-flag.spec.ts",
    "tools/kore/integration/config/fixtures/golden-path-workload-ingress.golden.yaml",
    "tools/kore/integration/platform/gateway-class.spec.ts",
    "tools/kore/integration/platform/gateway-database-listener.spec.ts",
    "tools/kore/integration/platform/gateway-external-delivery.spec.ts",
    "tools/kore/integration/platform/gateway-external-limits.spec.ts",
    "tools/kore/integration/platform/gateway-external.spec.ts",
    "tools/kore/integration/platform/gateway-proxy-defaults.spec.ts",
    "tools/kore/integration/platform/gateway-service-support.ts",
    "tools/kore/integration/platform/gateway-service.spec.ts",
    "tools/kore/integration/platform/gateway-shared-routes.spec.ts",
    "tools/kore/integration/platform/gateway-shared-wildcard.spec.ts",
    "tools/kore/integration/platform/hostname-ownership-zones.spec.ts",
    "tools/kore/integration/platform/ingress-measurement.spec.ts",
    "tools/kore/integration/platform/platform-domain-shared-gateway.spec.ts",
    "tools/kore/integration/platform/platform.readiness-agentgateway.spec.ts",
    "tools/kore/integration/platform/service-composition-shared-gateway.spec.ts",
    "tools/kore/integration/platform/shared-gateway-route-namespaces.spec.ts",
    "tools/kore/integration/platform/shared-gateway-routes.spec.ts",
    "tools/kore/integration/platform/suborg-listener-set-render.spec.ts",
    "tools/*/integration/contracts/name-serving/**",
  ]
---

# Name serving

A name is served when a request for it reaches the right workload through a
Gateway. Name serving is the domain that runs the platform's Gateways, decides
which routes and listeners each one admits, and keeps every hostname to one
owner. It releases the certificate a listener presents. Names and certificates
owns the issuers that sign it and the DNS record that points at the Gateway,
and Host and node owns the host port that publishes it.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **One platform Gateway with a readiness check** (capability
  `platform-gateway`). `kore-gateway` in `kore-system` serves the Gateway API
  for the whole platform. The platform chart `kore-platform-config` renders it
  and its Service, with the port the overlay declares. Kore waits until the
  Gateway is Programmed, and until a route it waits on is Accepted, before it
  calls the step done. Decided by
  [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md) and
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#decision).
- **agentgateway serves ingress** (capability `agentgateway-ingress`). With
  `ingress-agentgateway` on, agentgateway, not Istio, implements the Gateway
  API. ztunnel stays for workload identity and mutual TLS. Activated in local
  on idea 0002's live run (#207); the ingress footprint was measured as the
  idea's outcome (#212). Decided by
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#decision).
- **The Istio gateway proxy released on a class change** (capability
  `gateway-class-change-release`). When the Gateway's class changes to
  agentgateway, kore releases the Istio proxy in the same run, so the Gateway
  keeps one owner. Activated in local on idea 0003's live run (#207). Decided by
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#consequences).
- **A rollback to Istio in order** (capability `gateway-rollback-order`). With
  `gateway-rollback-order` on and agentgateway turned off, `kore local up`
  reconciles every component first, then refuses, naming the two
  `helm uninstall` steps the operator runs, and exits non-zero. Activated in
  local on idea 0004's live run (#207). Decided by
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#consequences).
- **Each delivered service at its default host** (capability
  `service-default-hostname`). A service gets
  `<service>.<organization>.<platform domain>`. The golden-path workload chart
  renders, for that host, a Gateway and a route in the service namespace, plus
  a certificate request from `templates/certificate.yaml`, or, with
  `platform-shared-gateway` on and the host inside the platform domain, only a
  route on the shared Gateway. The certificate request is Names and
  certificates' rule, which that domain owns (#2553 split it out of
  `ingress.yaml`); this domain owns the Gateway and the route. Decided by
  [Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md#decision),
  "Every organization gets one default zone", Names and certificates' ADR,
  whose zones this domain reads (#2554).
- **One owner per hostname, audited** (capability `hostname-ownership-audit`).
  With `platform-hostname-ownership` on, the `KoreHostnameOwnership` Gatekeeper
  constraint reports a route whose host is outside its organization's zones or
  already held by another namespace. It runs in `dryrun`. Decided by
  [Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md#decision),
  "One owner per hostname".

### Built on "The platform owns the Gateway, its listeners and its certificate; charts own routes only", "The shared Gateway admits routes only from platform-labelled namespaces", "The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes", "Services attach to the platform Gateways through ListenerSets and hostname claims" and "vps has an internal Gateway on the tailnet and an external Gateway on public 443"

The rest of this domain's offer rests on five ADRs, all accepted on #2551
(2026-11-30). Their capabilities are listed in `CAPABILITIES.md`; the items
below are built behind the flags they name.

- **The shared Gateway and its platform wildcard listener**
  ([The platform owns the Gateway, its listeners and its certificate; charts own routes only](decisions/0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md)),
  **admitting routes only from platform-labelled namespaces**
  ([The shared Gateway admits routes only from platform-labelled namespaces](decisions/0134-the-shared-gateway-admits-routes-only-from-platform-labelled-namespaces.md)).
  Built behind `platform-shared-gateway`, which is on in local after idea
  0049's live run (#1210, #1359).
- **A database passthrough listener on 5432**
  ([The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md)).
  Built behind `database-routes`, which is on in local. Idea 0070 records a
  confirmed live run (#1225), yet `harness flag progress` reports it with no
  live run; see Open questions.
- **Service ListenerSets and hostname claims**
  ([Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md)).
  The claim rules, the reserved-name file, `kore validate` and the judge
  precheck's claim check are built; the flag `service-listener-sets` is off
  everywhere. Items: #1634 (each suborg's internal wildcard ListenerSet), #1636
  (each service's route and its claimed names' listeners), #1642 (the
  constraint reads claims from the Service and covers every hostname-carrying
  kind), #1646 (each hostname's chain in `kore platform status`), #1653 (the
  contract that removes the per-service Gateway path) and #1673 (sandbox
  suborgs), with #1242 (one derivation of the Service host, paused).
- **An internal Gateway on the tailnet and an external Gateway on public 443**
  ([vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md)),
  with the limits on the external Gateway. The environment's `gateways` field
  and the external Gateway are built behind `external-gateway` and
  `external-gateway-limits`, both off everywhere. #1675 adds a per-client rate
  key.

## What it does not offer

Each line below is "not today". Each would come as a filed capability request,
unless it restates a rule cited beside it.

- **Uninstalling the agentgateway CRDs or a gated-off gateway release.** Not
  offered: kore never uninstalls CRDs, and that consent stays with the
  operator. A run that needs it refuses and names the `helm uninstall` steps
  ([agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#consequences)).
- **Replacing the mesh with agentgateway.** Name serving does not offer it
  today. [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md) makes it a separate idea, raised only with the measured
  evidence; it would come as a filed capability request against Mesh and
  network security.
- **Enforcing hostname ownership at admission.** Not offered today: the
  constraint stays in `dryrun` until its audit is clean
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md#decision)).
- **Admission that fails closed for hostnames while Gatekeeper is down.** Name
  serving does not offer it today; it would come as a filed capability
  request. Under [Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md) the owner accepted fail-open hostname
  admission on 2026-11-20 as a recorded exception, because the claim check,
  the listener match and the older-listener-wins rule stay closed; #1626
  records it beside AGENTS.md's Fail closed.
- **A per-client rate limit on the external Gateway.** Name serving does not
  offer it today. #1675 adds it once a live proof shows the proxy sees the real
  client address ([vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md)).
- **Database, TCP, TLS passthrough or platform names on the external
  Gateway.** Name serving does not offer them today; each would come as a
  filed capability request. [vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md) keeps the external Gateway
  to HTTPS routes of services that opt in, and the flag manifest marks
  `database-routes` not applicable to vps.
- **A platform sign-in for a public service.** Name serving does not offer it
  today; it would come as a filed capability request, against Identity and
  access. [vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md) keeps Keycloak, Backstage and Argo CD
  internal-only.
- **Tuning a Gateway limit from an app record.** Name serving does not offer
  it today; it would come as a filed capability request. Under [vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md)
  the limits live in the overlay and raising one is a platform
  change.
- **Issuing a certificate, answering DNS or writing a public record.** Name
  serving does not offer it today; it would come as a filed capability request
  against Names and certificates, which owns the local CA, the issuers, every
  certificate request except the Gateway's and its listeners', the platform DNS
  and ExternalDNS
  ([Platform principles](../../principles/platform/README.md), One owner per resource). Name
  serving requests the Gateway's and its listeners' certificates through its own
  templates, and cert-manager issues them from the issuers that Names and
  certificates owns. A listener names the Secret it serves. The workload chart's
  `certificate.yaml`
  renders a service's certificate request beside its Gateway and route; that
  object is Names and certificates', and #2553 moved it into a template that
  domain owns.
- **Publishing a Gateway on a host port, or the port table.** Name serving
  does not offer it today; it would come as a filed capability request against
  Host and node, which owns the host's network role (#1628, #1632)
  ([Platform principles](../../principles/platform/README.md), One owner per resource). On k3d,
  Local environment owns the node-port mapping
  ([The k3d Gateway answers through a node port behind the load balancer](../local-environment/decisions/0085-k3d-gateway-answers-through-a-node-port.md)).
- **Enrolling the gateway data plane in the mesh, or its scrape bypass.** Name
  serving does not offer it today; it would come as a filed capability request
  against Mesh and network security, which owns `agentgateway-mesh-enrollment`
  and the bypass (#2509)
  ([Platform principles](../../principles/platform/README.md), One owner per resource;
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#consequences)'s
  addendum).

## Next to other domains

- **Names and certificates** owns the local CA and the issuers, the wildcard
  certificate the shared listener serves
  (`platform-config/templates/wildcard-certificate.yaml`), the platform DNS
  that resolves a name to the Gateway, ExternalDNS and the domain
  ([Issue the local TLS certificate before installing the Gateway](../names-certificates/decisions/0013-local-tls-before-gateway.md), [Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md), [Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md), [A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](../names-certificates/decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md), [Internal names resolve through the platform DNS on the tailnet by split DNS](../names-certificates/decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md)).
  This domain owns the listener that presents a certificate; that domain owns
  the certificate and its request, including the one `certificate.yaml` renders
  (#2553). [Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md) is that domain's ADR. It decides this domain's
  default host and hostname-ownership rule from the organizations' zones, which
  that domain offers and this one reads (#2554), so both capabilities list
  `names-certificates` among their products.
- **Host and node** publishes each Gateway's node port on the vps host and
  keeps the port table `kore validate` checks the overlay against (#1628,
  #1632; [vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md)).
- **Mesh and network security** enrolls the gateway data plane and keeps its
  listener-port `PeerAuthentication` and the scrape bypass (capability
  `gateway-mesh-enrollment`; [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md)'s addendum). Its `mesh-policy.yaml`
  lets only the Gateway's listener port into `kore-system`.
- **Suborg tenancy** owns the Organization and Service APIs. Its Organization
  composition renders each suborg's internal wildcard ListenerSet (#1634) from
  this domain's template and RBAC (`suborg-listener-set-rbac.yaml`).
- **Golden-path app kit** owns the workload chart; this domain owns its
  `ingress.yaml`, which renders a service's Gateway and route; its certificate
  request is Names and certificates' (#2553).
- **App release pipeline** owns the delivery ApplicationSet that hands the
  workload chart its `ingress.host` and `ingress.sharedGateway`.
- **Data services** owns each database's TLS route ([Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](../data-services/decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md)); this domain owns
  the listener it attaches to ([The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md)).
- **Admission policy** owns the Gatekeeper engine and the audit-first
  promotion; this domain owns the hostname constraint and its tests.
- **Catalog engine** waits on each release's readiness and owns the
  `readiness*` module family in `tools/kore/src/platform/`. This domain owns
  `readiness-gateway*` inside it, the Gateway and route checks.
- **Operator portal and GitOps** and **Identity and access** attach their own
  routes to the shared Gateway, and own those routes.
- **Telemetry** owns the agentgateway data-plane metrics and their scrape
  (ideas 0095 and 0096).
- **Names serve on vps** is the cross-domain product that proves the internal
  and external paths end to end (#1648, #1651). **A suborg is a safe sandbox**
  needs claims confined to a sandbox suborg's own zone (#1673).

## Invariants

- **The Gateway API is the only ingress API.** agentgateway implements it;
  ztunnel keeps workload identity, mutual TLS and the peer identity OPA
  receives
  ([agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#decision);
  [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md)).
- **One owner per Gateway.** The platform chart in `kore-system` owns each
  Gateway object and its Service, and a class change releases the old proxy in
  the same run, so no two tools manage one Gateway
  ([Platform principles](../../principles/platform/README.md), One owner per resource;
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#consequences)).
- **One owner per hostname.** A route's host lies inside its organization's
  zones and is held by one owner; the constraint that checks it starts in audit
  mode
  ([Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md#decision);
  [AGENTS.md](../../principles/platform/README.md), A change activates in stages, each on proof).
- **Kore never uninstalls the gateway CRDs.** A rollback that needs them gone
  refuses, names the operator's `helm uninstall` steps and exits non-zero
  ([agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#consequences)).
- **A step is done when the Gateway is Programmed and the routes it waits on
  are Accepted.** A failed check names the Gateway or route and its condition,
  never only a timeout
  ([Platform principles](../../principles/platform/README.md), It just works).
- **Config is validated before any mutation.** The environment's Gateway fields and
  every hostname claim are checked by `kore validate` and the preflight before
  any mutation.
- **Live proof before it counts.** A change to what a Gateway serves declares a
  safety pattern. A flagged change ships with its flag off in every overlay,
  and only `harness flag activate` turns it on, after a recorded live-run
  outcome for that flag and environment. A cluster-facing
  `no-behaviour-change` has no flag, so it needs a live run before merge
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **Pinned versions.** The Gateway API and agentgateway run at exact versions
  from `infra/catalog/versions.yaml`
  ([Platform principles](../../principles/platform/README.md), Pin everything).
- **Apps name no Gateway implementation.** An app's record and chart name a
  host, never a class or a provider; the environment declares its Gateways
  ([Platform principles](../../principles/platform/README.md), Applications use
  open standards).
- **Status, validation and the claim check never mutate.**
  `hostname-check.ts` reads the working tree and contacts no cluster.
- **Side effects through the runner.** The gateway code reaches `helm` and
  `kubectl` only through the injectable runner.

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `infra/charts/platform-config/templates/gateway*.yaml`: the internal and
  external Gateways, their Service, the external Gateway's limits and the
  proxy's disruption budget. The rest of `kore-platform-config` (namespaces,
  the secret store, backup facts, the mesh policy, the wildcard certificate)
  stays with its own domains.
- `infra/charts/platform-certificate/`: `Chart.yaml`, `templates/certificate.yaml`
  and `templates/suborg-listeners.yaml`: the Gateway's certificate and the
  listeners' certificates. The four issuer templates (`acme-dns01.yaml`, `ca.yaml`,
  `foreign-certificates.yaml` and `suborg-wildcards.yaml`) and `values.yaml` stay
  with Names and certificates. Name serving changes its own keys in `values.yaml`
  only through a change that Names and certificates reviews, and a version bump of
  `Chart.yaml` that an issuer change needs is a mechanical edit made in that change,
  which Name serving reviews.
- `infra/charts/golden-path-workload/templates/ingress.yaml` and its golden
  fixture: a service's Gateway and route. The certificate request is in
  `certificate.yaml`, which Names and certificates' owns (#2553).
- `infra/charts/platform-apis/templates/suborg-listener-set-rbac.yaml`: what a
  suborg may do with ListenerSets.
- `infra/charts/kore-hostname-ownership*/**`, `hostnameownership.yaml` and the
  `host-*.yaml` test objects: the hostname constraint and its tests.
- `infra/catalog/reserved-hostnames.json` and its schema: the reserved names
  the owner reviews.
- The agentgateway values under `infra/environments/*/values/` and its mirror
  values.
- `tools/kore/src/config/`: `gateways*` (the environment's Gateways),
  `external-gateway-data*`, `hostname-check*`, `hostname-claims*` and
  `reserved-hostnames*` (the claim rules), and the listener-set spec of
  `platform-domain`.
- `tools/kore/src/platform/`: `gateway-class-change*`, `readiness-gateway*`,
  `ingress-*` (the ingress measurement of [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md)), the
  agentgateway fixtures and install spec, and the shared-Gateway specs of
  `helm` and `enrollment`.
- The listener probe and live-proof scripts in `tools/kore/scripts/`, their
  specs, and `docs/operations/agentgateway-listener-probe.md`.
- `tools/harness/src/judge/hostname-claims*` and `precheck-hostnames.spec.ts`:
  the judge precheck's claim check.
- The gateway, listener and hostname integration specs named in `owns:`.
- `tools/*/integration/contracts/name-serving/**`: the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed:
  - `gateway-mesh-enrollment.spec.ts`, `platform.agentgateway-enrollment.spec.ts`
    and the `mesh-*` Gatekeeper objects: Mesh and network security's.
  - `platform.agentgateway-data-plane-metrics.spec.ts`,
    `agentgateway-data-plane-metrics-chart.spec.ts` and
    `docs/operations/agentgateway-data-plane-series.md`: Telemetry's.
  - The database-routes composition in `infra/apis/postgresql/` and
    `platform-domain-database-routes.spec.ts`: Data services'.
  - `platform-backstage-shared-gateway.spec.ts` and
    `platform-keycloak-gateway.spec.ts`: each tests its own chart's route, so
    each stays with Operator portal and GitOps or Identity and access.
  - `tools/kore/src/config/platform-domain.ts` and `internal-zone.ts`: they
    hand every chart its domain values, which Names and certificates decides.
  - `infra/environments/*/values/platform-config.yaml`: it holds the values of
    every template in `kore-platform-config`.
  - `gateway-proof*`, `gateway-cluster*` and `gateway.live.spec.ts`, the opt-in
    Gateway, TLS and Secret proof of
    [Issue the local TLS certificate before installing the Gateway](../names-certificates/decisions/0013-local-tls-before-gateway.md), Names and
    certificates' ADR. It judges a route and a certificate in one proof, so it
    stays unclaimed here until its route check is split out.
    `readiness-gateway*` imports that route check.
- Straddling: the context map's code lines start another domain from a wider
  path that holds these files. Each is a carve-out for that path's owner,
  listed as a follow-up on this charter's pull request; until then the
  ownership check reports the overlap once both charters claim it:
  - `infra/charts/platform-config/templates/gateway*.yaml` sit in
    `infra/charts/platform-config/**`, which the context map starts Operator
    portal and GitOps from. Mesh and network security already claims
    `mesh-policy.yaml` from the same chart. Carve-out: #2739.
  - The hostname test files sit under `infra/policies/gatekeeper/**`, which
    the context map starts Admission policy from. The context map also says
    the `kore-hostname-ownership*` charts stay with the domain whose rules they
    hold, which is this one. Carve-out: #2740.
  - `readiness-gateway*` sits in the catalog engine's `readiness*` family in
    `tools/kore/src/platform/`. Carve-out: #2741.
  - `gateway-proxy-budget.yaml` implements [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md) (accepted 2026-12-02,
    platform-wide).

## Capability requests

Name serving files requests against:

- **Names and certificates:** the internal wildcard certificate each suborg
  ListenerSet serves (#1634), the certificate of each claimed external name
  (#1636), the issuer a sandbox suborg uses (#1673), the default-host
  certificate split out of `ingress.yaml` (#2553), and each organization's
  zones, which the default host and the ownership audit read (#2554).
- **Host and node:** each Gateway published on the vps host and the port table
  (#1628, #1632).
- **Suborg tenancy:** the Organization composition that renders a suborg's
  ListenerSet (#1634), and the `sandbox` field on the Organization API (#1673).
- **Admission policy:** the sync of the Service object's `spec.hostnames` and
  the reserved-name ConfigMap through `kore-policy-sync` (#1642).

The context map's row for this domain names Names and certificates and Host and
node; Suborg tenancy and Admission policy are added here, and that follow-up is
the context map's owner's.

Requests filed against Name serving: Suborg tenancy (#1634), A suborg is a safe
sandbox, Names serve on vps, and Data services ([Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](../data-services/decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md)), per the context map.
Capabilities found while drafting this charter are filed as requests against
this domain:

- #2551 decided [The platform owns the Gateway, its listeners and its certificate; charts own routes only](decisions/0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md), [The shared Gateway admits routes only from platform-labelled namespaces](decisions/0134-the-shared-gateway-admits-routes-only-from-platform-labelled-namespaces.md), [The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md), [Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md) and [vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md) on 2026-11-30, so the
  shared Gateway, the database listener, ListenerSets and claims, and the two
  Gateways are capabilities. The owner had settled 0159's and 0160's parked
  questions on 2026-11-20 (#1626).

## Open questions

- **Does `database-routes` have a recorded local proof?** Idea 0070 records a
  confirmed live run on #1225, but `harness flag progress --environment local`
  reports the flag on with no live run. Evidence and activation owns that
  lookup.
- **#1626 may be partly done.** The four drafted decisions already carry the
  numbers 0157 to 0160; what is left is the refinement pointers and the
  AGENTS.md exception.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md)
(`accepted`),
[The platform owns the Gateway, its listeners and its certificate; charts own routes only](decisions/0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md),
[The shared Gateway admits routes only from platform-labelled namespaces](decisions/0134-the-shared-gateway-admits-routes-only-from-platform-labelled-namespaces.md),
[The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md),
[Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md)
and
[vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md)
(all `accepted` on #2551, 2026-11-30). They move into `decisions/` here with #2429. [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md), which
binds the Gateway API with the mesh and identity, stays platform-wide, and [Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md),
which decides the default host and one owner per hostname, is Names and
certificates'.
