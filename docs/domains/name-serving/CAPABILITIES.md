---
status: active
summary: The capabilities Name serving offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the shared Gateway, the database listener, ListenerSets and claims, and the two vps Gateways are decided by "The platform owns the Gateway, its listeners and its certificate; charts own routes only", "The shared Gateway admits routes only from platform-labelled namespaces", "The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes", "Services attach to the platform Gateways through ListenerSets and hostname claims" and "vps has an internal Gateway on the tailnet and an external Gateway on public 443", which the owner accepted on #2551 on 2026-11-30.
last-verified: 2026-12-02
capabilities:
  [
    {
      id: platform-gateway,
      title: One platform Gateway in kore-system with a readiness check,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: the platform Gateway has run since “Use Istio ambient as the Gateway API implementation” (2026-09-12), before “Live proof gates activation, not merge” put changes behind flags; what implements it is ingress-agentgateway's",
      products: [name-serving, golden-path, portal, names-on-vps],
      items: [],
      decided-by: [6, 81],
      environments: {},
    },
    {
      id: gateway-certificate-release,
      title: "The kore-local-tls release waits for the platform Gateway's certificate, and kore-platform-config creates the Gateway only after it",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: the kore-local-tls release has run since “Issue the local TLS certificate before installing the Gateway” (2026-09-30), before “Live proof gates activation, not merge” put changes behind flags; the Gateway cannot be Programmed without it",
      products:
        [name-serving, names-certificates, local-environment, catalog-engine],
      items: [],
      decided-by: [13, 133],
      environments: {},
    },
    {
      id: agentgateway-ingress,
      title: agentgateway serves the Gateway API for ingress,
      status: decided,
      flag: ingress-agentgateway,
      products: [name-serving, identity, names-on-vps],
      items: [207, 208, 212],
      decided-by: [81],
      environments: { local: "idea 0002 outcome, live run on #207" },
    },
    {
      id: gateway-class-change-release,
      title: The Istio gateway proxy released when the Gateway class changes,
      status: decided,
      flag: gateway-class-change-release,
      products: [name-serving, names-on-vps],
      items: [207],
      decided-by: [81],
      environments: { local: "idea 0003 outcome, live run on #207" },
    },
    {
      id: gateway-rollback-order,
      title: A rollback to Istio ingress that reconciles first and names the operator's uninstall steps,
      status: decided,
      flag: gateway-rollback-order,
      products: [name-serving, local-environment],
      items: [207],
      decided-by: [81],
      environments: { local: "idea 0004 outcome, live run on #207" },
    },
    {
      id: service-default-hostname,
      title: Each delivered service served over HTTPS at its default host,
      status: decided,
      flag: none,
      flag-reason: "Rides App release pipeline's delivery path, which platform-argocd-delivery gates: the workload chart renders nothing for a host unless the delivery ApplicationSet sets ingress.host, so no second flag guards it",
      products:
        [
          name-serving,
          names-certificates,
          golden-path,
          app-release,
          ship-an-app,
        ],
      items: [1242],
      decided-by: [42],
      environments: {},
    },
    {
      id: hostname-ownership-audit,
      title: An audit that every route's host sits in its organization's zones and has one owner,
      status: decided,
      flag: platform-hostname-ownership,
      products:
        [name-serving, names-certificates, suborgs, suborg-sandbox, policy],
      items: [1642],
      decided-by: [42],
      environments: {},
    },
    {
      id: platform-shared-gateway,
      title: "The platform's shared Gateway in kore-system with a wildcard HTTPS listener that admits routes only from namespaces labelled platform.kore.dev/shared-gateway",
      status: live,
      flag: platform-shared-gateway,
      products: [name-serving, names-certificates, golden-path, portal],
      items: [1210, 1359],
      decided-by: [133, 134],
      environments: { local: "idea 0049 outcome, live run on #1210 and #1359" },
    },
    {
      id: database-passthrough-listener,
      title: "With database-routes on, the shared Gateway serves a TLS passthrough listener on loopback 5432 that an environment can opt out of",
      status: decided,
      flag: database-routes,
      products: [name-serving, data-services, local-environment],
      items: [1220, 1225],
      decided-by: [136],
      environments: { local: "idea 0070 outcome, live run on #1225" },
    },
    {
      id: service-listener-sets,
      title: "A service attaches to the platform Gateways through a ListenerSet in its suborg namespace, and its hostnames are claimed in its record, first merged wins",
      status: decided,
      flag: service-listener-sets,
      products: [name-serving, names-certificates, suborgs, ship-an-app],
      items: [1634, 1636, 1642, 1646, 1653, 1673],
      decided-by: [159],
      environments: {},
    },
    {
      id: vps-external-gateway,
      title: "vps runs an internal Gateway on the tailnet and an external Gateway on public 443 that carries only the HTTPS routes of services whose record opts in",
      status: decided,
      flag: external-gateway,
      products: [name-serving, names-on-vps, ship-an-app],
      items: [1675],
      decided-by: [160],
      environments: {},
    },
  ]
---

# Name serving capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## platform-gateway

`kore-gateway` in `kore-system` is the platform's one Gateway. The platform
chart `kore-platform-config` renders it (`templates/gateway.yaml`) with its
HTTPS listener, and its Service (`templates/gateway-service.yaml`) with the port
and node port the overlay declares. During `kore platform up` and
`kore local up`, `readiness-gateway.ts` waits until the Gateway is Accepted,
has an address and is Programmed. A step that waits on a route waits until
the route is Accepted with its references resolved. A failure names the unmet
condition.

- **Decided by** [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md)
  (accepted), which made the Gateway API the platform's ingress API, and
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#decision)
  (accepted), which keeps it while agentgateway serves it.
- **Flag:** none. The platform Gateway is older than flags. Which
  implementation serves it is `agentgateway-ingress`'s flag.
- **Products:** Name serving itself; Golden-path app kit and Operator portal
  and GitOps, whose routes attach to it; Names serve on vps, which proves it
  end to end.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## gateway-certificate-release

The `kore-local-tls` release, the `platform-certificate` chart, renders the
Gateway's `Certificate` for the platform host from `issuer.name`. Its readiness
waits until the Certificate is Ready and its Secret holds `tls.crt` and
`tls.key`, and prints neither. `kore-platform-config` depends on `kore-local-tls`
in the catalog, so the Gateway is created only after its certificate exists.
The opt-in proof (`npm run test:live:gateway`, `gateway-proof.ts`) checks the
Gateway, the certificate and the Secret together. Its platform-creation test
also needs the two lock variables that the
[policy changes](../../operations/policy-changes.md) page names.

- **Decided by**
  [Issue the local TLS certificate before installing the Gateway](../names-certificates/decisions/0013-local-tls-before-gateway.md#decision)
  (accepted): "The certificate has its own catalog release, `kore-local-tls`"
  and "`kore-platform-config` depends on `kore-local-tls`".
  [The platform owns the Gateway, its listeners and its certificate; charts own routes only](decisions/0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md#decision)
  (accepted) gives the Gateway's listeners and their certificates to the
  platform.
- **Flag:** none. The release is older than flags, and the Gateway cannot be
  Programmed without it.
- **Products:** Name serving, which owns the release and whose Gateway presents
  the certificate; Names and certificates, which owns the issuers in the
  `platform-certificate` chart; Local environment; the catalog engine, which
  orders the two releases.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## agentgateway-ingress

With `ingress-agentgateway` on, the catalog installs `agentgateway-crds` and
`agentgateway` at the version pinned in `infra/catalog/versions.yaml`, and the
Gateway's class becomes agentgateway's. ztunnel stays for workload identity
and mutual TLS. The ingress footprint was measured on k3d with the
`ingress-*` modules in `tools/kore/src/platform/` and recorded as the idea's
outcome.

- **Decided by**
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#decision)
  (accepted): "agentgateway serves Gateway API ingress."
- **Flag:** `ingress-agentgateway`, on in local and off in vps and
  managed-example.
- **Products:** Name serving itself; Identity and access, whose identity chain
  was re-proven behind it (#208, [Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](../identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md)); Names serve on vps.
- **Items:** #207 (the switch and its live proof), #208 (the identity chain)
  and #212 (the measurement), all closed.
- **Environments:** local, on idea 0002's confirmed live run (#207).

## gateway-class-change-release

When the Gateway's class changes from Istio to agentgateway, kore releases the
Istio gateway proxy in phase 2 of the same run
(`tools/kore/src/platform/gateway-class-change.ts`), so the Gateway is left
with one owner.

- **Decided by**
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#consequences)
  (accepted), whose consequences keep `gateway-class-change-release` gating the
  class change.
- **Flag:** `gateway-class-change-release`, on in local.
- **Products:** Name serving itself; Names serve on vps, where the class
  changes when agentgateway turns on.
- **Items:** #207, closed.
- **Environments:** local, on idea 0003's confirmed live run (#207).

## gateway-rollback-order

With agentgateway turned off over a cluster that still runs it, kore refuses
to reconcile the gated-off release. With `gateway-rollback-order` on, it
reconciles every component first, so `kore-platform-config` re-renders with
the flag off, and only then refuses. Either way it names the two
`helm uninstall` steps the operator runs and exits non-zero. Kore never
uninstalls the CRDs itself.

- **Decided by**
  [agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md#consequences)
  (accepted), "Rollback stays operator-run" and the refusal that moves later
  under its own flag.
- **Flag:** `gateway-rollback-order`, on in local.
- **Products:** Name serving itself; Local environment, whose `kore local up`
  runs the rollback.
- **Items:** #207, closed.
- **Environments:** local, on idea 0004's confirmed live run (#207).

## service-default-hostname

A delivered service gets the host `<service>.<organization>.<platform domain>`.
The delivery ApplicationSet hands the golden-path workload chart its
`ingress.host`, and the chart's `templates/ingress.yaml` renders a Gateway with
one listener for that host and a route, all in the service namespace; its
certificate request is `templates/certificate.yaml`. With
`platform-shared-gateway` on and the host inside the platform domain, the chart
renders only a route on the shared Gateway. This capability is the Gateway and
the route. The certificate request is Names and certificates', and #2553 moved
it into a template that domain owns.

- **Decided by**
  [Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md#decision)
  (accepted): "Every organization gets one default zone", "so a service is
  reachable at `<service>.<organization>.<platform domain>`".
  [Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md) is Names and certificates' ADR (`classification.yaml`).
- **Flag:** none. It rides `platform-argocd-delivery`, App release pipeline's
  flag: nothing renders without `ingress.host`, which only the ApplicationSet
  sets.
- **Products:** Name serving itself; Names and certificates, whose ADR and
  zones decide the host and whose issuer signs its certificate (#2554);
  Golden-path app kit, whose chart holds the template; App release pipeline,
  whose ApplicationSet sets the host; Ship an app from push to flag-on.
- **Items:** #1242 (one derivation of the Service host, paused).
- **Environments:** none activated; it has no flag.

## hostname-ownership-audit

With `platform-hostname-ownership` on, the `kore-hostname-ownership-templates`
and `kore-hostname-ownership` releases install the `KoreHostnameOwnership`
template and its constraint. It reports a route whose host is outside its
organization's zones, or already held by a route in another namespace. It runs
in `dryrun`, so it reports and never refuses.

- **Decided by**
  [Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md#decision)
  (accepted): "One owner per hostname", "starting in audit mode".
- **Flag:** `platform-hostname-ownership`, off in every overlay.
- **Products:** Name serving itself; Names and certificates, whose ADR
  decides the rule and whose organization zones it checks against (#2554);
  Suborg tenancy, whose suborgs hold the names; A suborg is a safe sandbox; Admission policy, whose engine and
  promotion procedure it runs under.
- **Items:** #1642 (read claims from the Service object and cover every
  hostname-carrying kind, [Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md)).
- **Environments:** none activated.

## platform-shared-gateway

The platform's shared Gateway, `kore-gateway` in `kore-system`, carries a
wildcard HTTPS listener for the platform domain. With `platform-shared-gateway`
on, each HTTPS listener admits routes with `from: Selector`, matching the label
`platform.kore.dev/shared-gateway: "true"`, which the platform charts and the
golden-path ApplicationSet set on the namespaces they own. The platform owns the
Gateway, its listeners and its certificate; a chart owns only its routes. With
the flag off, the listeners keep `from: All` and the rendered Gateway is
unchanged.

- **Decided by** [The platform owns the Gateway, its listeners and its certificate; charts own routes only](decisions/0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md#decision)
  (accepted, "charts own routes only") and
  [The shared Gateway admits routes only from platform-labelled namespaces](decisions/0134-the-shared-gateway-admits-routes-only-from-platform-labelled-namespaces.md#decision)
  (accepted, "admits routes only from platform-labelled namespaces"), both
  accepted on #2551, 2026-11-30.
- **Flag:** `platform-shared-gateway`, on in local and off in vps and
  managed-example.
- **Products:** Name serving itself; Names and certificates, whose wildcard it
  holds; Golden-path app kit and Operator portal, whose routes attach to it.
- **Items:** #1210 and #1359, the items behind the local live run that turned the flag on.
- **Environments:** local, on idea 0049's live run (#1210, #1359).

## database-passthrough-listener

With `database-routes` on, the shared Gateway gains a TLS passthrough listener
on loopback 5432, its Service a second port and node port, and the overlay a
5432 mapping that an environment can opt out of. Off, nothing renders.

- **Decided by** [The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md#decision)
  (accepted on #2551, 2026-11-30).
- **Flag:** `database-routes`, on in local; not applicable to vps.
- **Products:** Name serving itself; Data services, whose database routes use
  the listener; Local environment, which maps the port.
- **Items:** #1220 (the source issue) and #1225, the live run.
- **Environments:** local, on idea 0070's live run (#1225).

## service-listener-sets

A service attaches to the platform Gateways through a ListenerSet and a route in
its own suborg namespace, rendered from its record. Its hostnames are claimed in
the record: the first merged claim wins and is exclusive. Validation and the
judge check the claims, the Gateway's own listener match and conflict rule
enforce them, and a Gatekeeper constraint reads them from the Service object,
with a reserved-name file the owner reviews.

- **Decided by** [Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md#decision)
  (accepted on #2551, 2026-11-30).
- **Flag:** `service-listener-sets`, off everywhere. The claim rules
  (`hostname-claims.ts`), `kore validate`, the judge precheck's claim check and
  `infra/catalog/reserved-hostnames.json` are built.
- **Products:** Name serving itself; Names and certificates, whose zones the
  claims stay inside; Suborgs; Ship an app.
- **Items:** #1634, #1636, #1642, #1646, #1653 and #1673, all open.
- **Environments:** none activated.

## vps-external-gateway

vps runs two Gateways: an internal one reachable only on the tailnet, which
keeps the name `kore-gateway` and carries every platform name and every service
by default, and an external one on public 80 and 443, which carries only the
HTTPS routes of services whose record opts in. Both are published as node ports
that the host's Ansible role maps to standard ports; the addresses are held by
the host, never by the repository. The external Gateway's limits sit behind
`external-gateway-limits`.

- **Decided by** [vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md#decision)
  (accepted on #2551, 2026-11-30), which also refines [The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md) so the external
  Gateway runs behind `external-gateway`.
- **Flag:** `external-gateway`, off everywhere. `external-gateway-limits` is a
  separate flag, also off everywhere.
- **Products:** Name serving itself; Names on vps, which proves it; Ship an app.
- **Items:** #1675, open: it adds a per-client rate key.
- **Environments:** none activated.

## Not yet a capability

These are built or planned, but rest on [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md), which is `proposed`. A
capability enters this list only once an accepted ADR or a closed decision item
decides it.

- **The gateway proxy's replicas and disruption budget** ([Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md),
  accepted 2026-12-02, platform-wide). Built behind `gateway-proxy-defaults`, off
  everywhere.
- **The static listener on kore-nonprod and kore-prod**, from
  [vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md#amendment-2026-12-12-nonprod-and-prod).
  The names lead proposed it on [Record the public name decisions for nonprod and prod](https://github.com/corekraft/kore/issues/5162). It holds one HTTPS listener for
  `*.platform.<platform domain>`. The flag `external-gateway-static-listener`
  gates it. That flag is not yet in the flag catalog, and it is off everywhere.
- **The ingress host on kore-epyc.** It passes public 80 and 443 by SNI to the
  Gateway node port of each cluster. It holds no key. Its role is off by default.
  The decision is [One ingress host on kore-epyc passes public 80 and 443 by SNI to each cluster, and each cluster ends its own TLS](decisions/0269-one-ingress-host-on-kore-epyc-passes-public-80-and-443-by-sni-to-each-cluster-and-each-cluster-ends-its-own-tls.md).
  The names lead proposed it on [Record the public name decisions for nonprod and prod](https://github.com/corekraft/kore/issues/5162).
