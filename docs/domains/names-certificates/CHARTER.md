---
status: active
summary: Names and certificates trusts the local CA on the host and in the cluster, issues the platform Gateway's certificate before the Gateway waits, renders the in-cluster CA on vps, derives each organization's zones from the environment's platform domain, issues each delivered service's default-host certificate, and keeps the local domain kore.internal. The owner accepted "Local names resolve through platform DNS and one loopback entry point", "Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap", "A name under another domain is served after an HTTP-01 proof, and certificates come from ACME", "Internal names resolve through the platform DNS on the tailnet by split DNS", "cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01", "external-dns publishes route records for the external Gateway behind external-dns", "One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records" and "The platform domain is a run-time value and the repository holds a placeholder" on #2633, so it also answers names from the platform DNS, issues ACME certificates, publishes route records and reads the domain at run time. It never runs a Gateway, a route or a host port.
last-verified: 2026-11-30
owns:
  [
    "docs/domains/names-certificates/**",
    "infra/charts/platform-certificate/**",
    "infra/charts/golden-path-workload/templates/certificate.yaml",
    "infra/charts/platform-dns/**",
    "infra/environments/{common,managed-example,vps}/values/cert-manager.yaml",
    "infra/environments/{common,managed-example,vps}/values/mirror/cert-manager.yaml",
    "infra/environments/{common,managed-example,vps}/values/external-dns.yaml",
    "infra/environments/{common,managed-example,vps}/values/mirror/external-dns.yaml",
    "infra/environments/{common,managed-example,vps}/values/platform-dns.yaml",
    "infra/environments/{common,managed-example,vps}/values/mirror/platform-dns.yaml",
    "infra/tofu/stacks/cloudflare/**",
    "tools/harness/wizards/cloudflare.sh",
    "tools/harness/integration/cloudflare-wizard.spec.ts",
    "tools/kore/scripts/external-dns-proof-root.mjs",
    "tools/kore/src/cli/commands-dns*",
    "tools/kore/src/resolver/**",
    "tools/kore/src/security/trust*",
    "tools/kore/src/security/local-ca-trust*",
    "tools/kore/src/security/cloudflare-token*",
    "tools/kore/src/config/acme-*",
    "tools/kore/src/config/dns-helm-args*",
    "tools/kore/src/config/external-dns*",
    "tools/kore/src/config/foreign-certificates*",
    "tools/kore/src/config/internal-zone*",
    "tools/kore/src/config/platform-cluster-resolution*",
    "tools/kore/src/config/platform-domain.ts",
    "tools/kore/src/config/platform-domain.spec.ts",
    "tools/kore/src/config/platform-domain-alias.spec.ts",
    "tools/kore/src/config/platform-domain-internal-zone.spec.ts",
    "tools/kore/src/config/platform-domain-run-time.spec.ts",
    "tools/kore/src/config/run-time*",
    "tools/kore/src/platform-domain.fixtures.ts",
    "tools/kore/src/platform/acme-dns01-token*",
    "tools/kore/src/platform/domain-expiry*",
    "tools/kore/src/platform/external-dns.live.spec.ts",
    "tools/kore/src/platform/external-dns-proof*",
    "tools/kore/src/platform/foreign-certificate*",
    "tools/kore/src/platform/fixtures/platform-certificate.local.yaml",
    "tools/kore/integration/local-platform-names.spec.ts",
    "tools/kore/integration/config/acme-*",
    "tools/kore/integration/config/golden-path-default-host-certificate-chart.spec.ts",
    "tools/kore/integration/config/fixtures/golden-path-workload-shared-gateway.golden.yaml",
    "tools/kore/integration/config/external-dns-flag.spec.ts",
    "tools/kore/integration/config/platform-dns-*",
    "tools/kore/integration/diagnostics/cloudflare-stack.spec.ts",
    "tools/kore/integration/platform/cluster-name-resolution*",
    "tools/kore/integration/platform/external-dns-scrape-upstream.spec.ts",
    "tools/kore/integration/platform/internal-zone-render.spec.ts",
    "tools/kore/integration/platform/platform-domain-rendering.spec.ts",
    "tools/*/integration/contracts/names-certificates/**",
  ]
---

# Names and certificates

A name works when it resolves to the platform and the certificate it presents
is trusted. Names and certificates is the domain that decides which names the
platform holds (the platform domain and each organization's zones), makes them
resolve (the platform DNS, the host resolver, and the route records external-dns
writes), and issues and trusts their certificates (the local CA, the in-cluster
CA, and ACME). It hands the certificate to the listener Name serving runs, and the
address to the host port Host and node publishes.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **The local CA trusted on the host and in the cluster** (capability
  `local-ca-trust`). `kore trust install --environment local` is an explicit,
  trust-changing step: it trusts the mkcert root on the developer's machine and
  gives the cluster the `kore-local-ca` ClusterIssuer that signs with it. A run
  that needs the issuer and finds none names the command to run. Decided by
  [Issue the local TLS certificate before installing the Gateway](decisions/0013-local-tls-before-gateway.md#decision) and
  [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md#decision).
- **The platform Gateway's certificate before the Gateway** (capability
  `local-gateway-certificate`). The `kore-local-tls` release (the
  `platform-certificate` chart) issues the Gateway's certificate and waits for
  it to be Ready and for its Secret to hold `tls.crt` and `tls.key`, never
  printing them. `kore-platform-config` depends on it, so the Gateway is
  created only after its certificate exists. Decided by
  [Issue the local TLS certificate before installing the Gateway](decisions/0013-local-tls-before-gateway.md#decision).
- **An in-cluster CA on vps** (capability `in-cluster-ca`). With
  `in-cluster-ca` on, the same chart renders a self-signed root that
  cert-manager creates inside the cluster, under local's issuer names, so its
  key never leaves the cluster. Off in every overlay. Decided by Host and
  node's
  [The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#decision),
  which places the chart with this domain.
- **Each organization's zones** (capability `organization-zones`). Every
  organization gets a default zone, `<organizationId>.<platform domain>`, and
  an internal zone, `<organizationId>.<internal domain>`. The platform domain is
  one per-environment field. Name serving's default host and hostname-ownership
  audit read these zones (`service-default-hostname`,
  `hostname-ownership-audit`; #2554). Delegated zones are decided too, but not
  built. Decided by
  [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md#decision)
  and its refinement for the internal zone (spec #1612, #1629).
- **A certificate for each delivered service's default host** (capability
  `default-host-certificate`). A cert-manager `Certificate` for
  `<service>.<organization>.<platform domain>`, signed by the environment's
  issuer, so every new service gets a certificate with no manual step. The
  workload chart renders it from `certificate.yaml`, beside Name serving's
  Gateway and route; #2553 split it into a template this domain owns. Decided
  by [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md#consequences)
  and [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md#decision).
- **The local domain is `kore.internal`** (capability `local-platform-domain`).
  The local overlay names one platform domain, `kore.internal`, and no alias.
  `kore dns install` writes the host resolver file for that one zone, and the
  host reaches the Gateway on 443. The release lock keeps its registry
  reference. Decided by
  [The local domain is kore.internal and kore.local stays a deprecated alias](decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md#decision)
  and
  [The kore.local listener and the 8443 mapping are removed](decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision).

### Decided on #2633: "Local names resolve through platform DNS and one loopback entry point", "Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap", "A name under another domain is served after an HTTP-01 proof, and certificates come from ACME", "Internal names resolve through the platform DNS on the tailnet by split DNS", "cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01", "external-dns publishes route records for the external Gateway behind external-dns", "One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records" and "The platform domain is a run-time value and the repository holds a placeholder"

The owner accepted these eight ADRs as written on 2026-11-30, on
[issue #2633](https://github.com/corekraft/kore/issues/2633), so this domain's
offer rests on them. Each decided capability is in `CAPABILITIES.md` with its
`decided-by`. The part an ADR defers is listed under "Not yet a capability"
there, and stays out of the capability list until a decision covers it.

- **Platform DNS and the host resolver**
  ([Local names resolve through platform DNS and one loopback entry point](decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md)):
  a pinned DNS in the cluster answers the platform zone on loopback. Built
  behind `platform-dns`, on in local after idea 0051's live run (#1210).
- **Pods resolve platform names and trust the local CA**
  ([Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md)):
  the `platform-dns` chart owns `coredns-custom`, and kore applies the
  `kore-local-ca` ConfigMap the portal mounts. Built behind `platform-dns`.
- **Internal names on the tailnet by split DNS**
  ([Internal names resolve through the platform DNS on the tailnet by split DNS](decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md)):
  the platform DNS answers the internal zone on the vps tailnet address (#1645).
- **ACME certificates**
  ([A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md),
  [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md)):
  DNS-01 through Cloudflare for per-suborg wildcards and HTTP-01 for each
  foreign name, staging before production. Built behind `acme-dns01` and
  `acme-issuers`, off everywhere. Items: #1624 (the vps proof), #1640 (the
  production issuers) and #1678 (foreign names).
- **Route records by external-dns**
  ([external-dns publishes route records for the external Gateway behind external-dns](decisions/0162-external-dns-publishes-route-records-for-the-external-gateway-behind-external-dns.md)):
  built behind `external-dns`, off everywhere, proven in local with the
  in-memory provider. Item: #1625 (the vps proof).
- **One Cloudflare zone, with fixed records in OpenTofu**
  ([One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md)):
  the `cloudflare` stack and the owner's token wizard are built. [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md) also
  retires delegated zones for vps. Item: #1623 (the refinement pointers on [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md) and [The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)).
- **The platform domain as a run-time value**
  ([The platform domain is a run-time value and the repository holds a placeholder](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md)):
  the vps overlay holds a placeholder and one variable supplies the real
  domain. Built (`run-time-domain.ts`, `run-time.ts`).

## What it does not offer

Each line below is "not today". Each would come as a filed capability request,
unless it restates a rule cited beside it.

- **Copying the local CA's root key to a host that is not k3d.** Not offered:
  `kore trust install` refuses a non-k3d provider, and vps makes its own CA
  inside the cluster instead
  ([The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Secrets live only in the secrets store).
- **Two owners of one ClusterIssuer.** Not offered: `kore validate` refuses
  `in-cluster-ca` on a k3d environment, where `kore trust install` already owns
  the issuer
  ([The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **A host outside an organization's zones, or a domain proved by a TXT
  record.** Not offered: [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md) makes a working delegation the only proof of
  control, and adding another needs a new ADR
  ([Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md#consequences)).
  [A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md) (accepted on #2633) serves a foreign name after an HTTP-01 proof
  instead.
- **Serving a domain's apex from a delegated subdomain.** Not offered: the
  apex needs the whole domain delegated
  ([Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md#consequences)).
- **A certificate from a public CA, or a public DNS record.** Names and
  certificates does not offer them today. Both are built dark, behind
  `acme-dns01`, `acme-issuers` and `external-dns`, which are off everywhere;
  until a recorded live outcome turns one on, the platform issues only from the
  local or in-cluster CA.
- **Writing a foreign domain's DNS, or holding its credential.** Names and
  certificates does not offer it today; it would come as a filed capability
  request. [A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md) and [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md) (accepted on #2633) leave the foreign owner to
  create the record.
- **Buying or registering the platform domain.** Names and certificates does
  not offer it today. The purchase is the owner's (#2115, #2609); this domain
  takes the domain as a run-time value under [The platform domain is a run-time value and the repository holds a placeholder](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md) (accepted on #2633).
- **Running a Gateway, a listener or a route, or checking who owns a
  hostname.** Names and certificates does not offer it today; it would come as
  a filed capability request against Name serving, which owns them
  ([Platform principles](../../principles/platform/README.md), One owner per resource). A
  listener names the Secret this domain's certificate fills.
- **Publishing the DNS or Gateway port on the vps host, or the host's tailnet
  DNS link.** Names and certificates does not offer it today; it would come as
  a filed capability request against Host and node, which owns the host, its
  port table and the agents VM's `kore-platform-dns` link
  ([Platform principles](../../principles/platform/README.md), One owner per resource).
- **The registry's serving CA, or reaching the registry by name.** Names and
  certificates does not offer them today; both are Images' ([Serve the internal registry over TLS and verify it everywhere](../images/decisions/0058-registry-transport-tls.md) and [The local registry is reached by name, and its port-forward is retired](../images/decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md)).
  The registry's name derives from this domain's platform domain.
- **Storing or rotating the Cloudflare tokens.** Names and certificates does
  not offer it today; Secrets owns the token source and the rotation marker
  that rolls external-dns (#1998). This domain owns the consumers and the
  owner's token step.
- **Alerting on a certificate, external-dns or the registration expiry.**
  Names and certificates does not offer it today; the alert rules and the one
  notify-only path are Signals and alerts' ([Platform alerts for external-dns and certificates are Grafana-managed rules](../signals-alerts/decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md), `accepted`; #2067).

## Next to other domains

- **Name serving** runs the platform Gateway, its listeners, the shared
  Gateway and the routes, and audits one owner per hostname. Its listeners
  present this domain's certificates. Its default host
  (`service-default-hostname`) and its ownership audit
  (`hostname-ownership-audit`) read this domain's organization zones, decided
  by this domain's [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md), so both list `names-certificates` among their
  products (#2554). The default-host certificate is no longer in Name serving's
  `ingress.yaml`: #2553 split it into `certificate.yaml`, which this domain
  owns. The opt-in Gateway proof
  (`gateway-proof*`), whose route check the catalog engine's
  `readiness-gateway*` imports, is not claimed here; an open question below
  asks who holds it.
- **Host and node** owns the vps host, its port table, the node ports it
  publishes on the tailnet, and the agents VM's platform DNS link. It writes
  the host-address ConfigMap the platform DNS reads on vps (#1645). Its [The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)
  decides the in-cluster CA this domain's chart renders.
- **Local environment** owns `kore local up`, the k3d cluster and its port
  mappings, `infra/environments/local/**` and the `trust` command's module
  (`cli/commands-local.ts`); this domain owns what `kore trust install` and
  `kore dns install` do. Its `local/host-resolver.ts` calls this domain's
  resolver code. Its `infra/environments/local/values/external-dns.yaml` and
  `platform-dns.yaml` set this domain's charts in local; those two files are
  not claimed here.
- **Images** owns the registry, its serving CA ([Serve the internal registry over TLS and verify it everywhere](../images/decisions/0058-registry-transport-tls.md)) and the registry
  name derivation (`registry-name*`, [The local registry is reached by name, and its port-forward is retired](../images/decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md)), which derives from this
  domain's platform domain. The release lock's registry reference stays as [The local domain is kore.internal and kore.local stays a deprecated alias](decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md)
  records.
- **Secrets** owns the Cloudflare token source and the external-dns rotation
  marker (`platform/external-dns-token*`, #1998). This domain owns the token
  consumers, external-dns and `acme-dns01`, and the owner's token step
  (`security/cloudflare-token*`, `platform/acme-dns01-token*`).
- **Signals and alerts** owns the alert rules for certificates and
  external-dns ([Platform alerts for external-dns and certificates are Grafana-managed rules](../signals-alerts/decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)) and the one notify-only path the registration expiry
  check routes through (#1622, #2067).
- **Suborg tenancy** owns the Organization API and its `spec.zone` and
  internal zone fields (`config/platform-claims*`); this domain decides the
  zones' derivation and their check (`internal-zone*`). It asks this domain for
  each suborg's internal wildcard certificate (#1634).
- **Golden-path app kit** and **App release pipeline** own the workload chart
  and the delivery ApplicationSet that hands it the host and issuer.
- **Operator portal and GitOps** owns `kore-platform-config`, including its
  `wildcard-certificate.yaml` template, which renders the platform wildcard and
  Keycloak's certificate. This domain does not claim that template; a change to
  what it issues is asked of Operator portal and GitOps. It also mounts the
  `kore-local-ca` ConfigMap ([Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md)). **Identity and access** serves Keycloak
  by a platform name.
- **Catalog engine** owns the `readiness*` family in `tools/kore/src/platform/`,
  including `readiness-certificate*` and `readiness-issuer*`, the checks for
  this domain's certificates and issuer, which are not claimed here. It also
  runs `kore-local-tls` before `kore-platform-config`.
- **Kore CLI** owns `kore doctor`; this domain owns the rules behind its
  run-time value and token Secret checks ([One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md) and [The platform domain is a run-time value and the repository holds a placeholder](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md)).
- **Admission policy** owns the Gatekeeper suites, including the cert-manager
  exemptions and RBAC objects.
- **Names serve on vps** proves the internal and external paths end to end
  (#1648, #1651), and needs this domain's issuers, platform DNS and route
  records. **A suborg is a safe sandbox** needs a sandbox suborg's internal
  certificate from the in-cluster CA (#1673).

## Invariants

- **cert-manager provides the `Certificate` contract everywhere.** The
  environment selects the issuer: the mkcert CA locally, an in-cluster or ACME
  issuer elsewhere
  ([Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md#decision)).
- **A Gateway's certificate exists before the Gateway waits.** The certificate
  has its own release, which `kore-platform-config` depends on; a release whose
  wait would block its own prerequisite is split
  ([Issue the local TLS certificate before installing the Gateway](decisions/0013-local-tls-before-gateway.md#decision)).
- **Trust changes are explicit.** `kore trust install` and `kore dns install`
  are named, confirmed host changes, each with its environment; nothing else
  edits the host's trust store or resolver
  ([Issue the local TLS certificate before installing the Gateway](decisions/0013-local-tls-before-gateway.md#decision);
  [AGENTS.md](../../principles/safety/README.md), Read-only by default, explicit to
  mutate).
- **One owner per CA.** Locally `kore trust install` owns `kore-local-ca`; on
  vps the `platform-certificate` chart does, and validation refuses both at
  once
  ([The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **Keys are never printed, and a CA key goes no further than its owner
  needs.** Readiness checks a certificate Secret holds `tls.crt` and `tls.key`
  without printing them. The local mkcert root's key goes only into the local
  k3d cluster, and vps's CA key never leaves the cluster that made it
  ([Issue the local TLS certificate before installing the Gateway](decisions/0013-local-tls-before-gateway.md#decision);
  [The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Secrets live only in the secrets store).
- **One default zone per organization, under its environment's platform
  domain.** Organization identifiers are unique, and the platform domain is a
  registrable domain separate from any organization's
  ([Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md#decision)).
- **The overlay names the platform domain; apps name none.** An app's chart
  and record name a host, never an issuer, a CA or a DNS provider
  ([Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md#consequences);
  [AGENTS.md](../../principles/platform/README.md), Applications use
  open standards).
- **A stale alias is refused, not ignored.** An overlay that still declares
  `platform.deprecatedAlias` fails validation, naming the field and the fix
  ([The kore.local listener and the 8443 mapping are removed](decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision)).
- **A domain change leaves the release lock alone.** The lock's registry
  reference moves only through a release
  ([The local domain is kore.internal and kore.local stays a deprecated alias](decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Deploy often from one trusted release).
- **Validate before touching a cluster.** The platform domain, the zones and
  each DNS and certificate flag's prerequisites are checked by `kore validate`
  before any mutation
  ([Safety principles](../../principles/safety/README.md), Validate before touching a cluster).
- **Live proof before it counts.** A change to what this domain issues or
  answers declares a safety pattern; a flagged change ships with its flag off,
  and only `harness flag activate` turns it on, after a recorded live-run
  outcome for that flag and environment
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **Pinned versions.** cert-manager, external-dns and the platform DNS image
  run at exact versions from `infra/catalog/versions.yaml`
  ([Platform principles](../../principles/platform/README.md), Pin everything).
- **Side effects through the runner.** The resolver install, its elevated
  rights and every `kubectl` call reach the host only through the injectable
  runner
  ([Code principles](../../principles/code/README.md), Side effects behind an interface).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `infra/charts/platform-certificate/**`: the `kore-local-tls` release, with
  the Gateway's certificate, the in-cluster CA, and the dark ACME issuers,
  suborg wildcards and foreign certificates.
- `infra/charts/platform-dns/**`: the platform DNS and its `coredns-custom`
  rewrite.
- The cert-manager, external-dns and platform-dns values in the common,
  managed-example and vps overlays and their mirrors. Local's overlay values
  are Local environment's.
- `infra/tofu/stacks/cloudflare/**` and the owner's Cloudflare wizard
  (`tools/harness/wizards/cloudflare.sh`) with its spec.
- `tools/kore/src/resolver/**` and `cli/commands-dns*`: `kore dns install`.
- `tools/kore/src/security/`: `trust*` and `local-ca-trust*`
  (`kore trust install`), and `cloudflare-token*` (the owner's token step).
- `tools/kore/src/config/`: `platform-domain.ts` and its domain, alias,
  internal-zone and run-time specs, `internal-zone*`, `run-time*`,
  `platform-cluster-resolution*`, `acme-*`, `dns-helm-args*`, `external-dns*`
  and `foreign-certificates*`. `platform-domain.fixtures.ts` holds the domain
  the fixtures default to.
- `tools/kore/src/platform/`: `acme-dns01-token*`, `foreign-certificate*`,
  `domain-expiry*`, the external-dns proof and its live spec, and the
  certificate fixture `fixtures/platform-certificate.local.yaml`.
- The integration specs named in `owns:`, and
  `tools/*/integration/contracts/names-certificates/**`, the contract tests
  this domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed:
  - `infra/charts/golden-path-workload/templates/ingress.yaml`: Name serving's
    Gateway and route; its certificate is `certificate.yaml`, claimed above.
  - `tools/kore/src/local/host-resolver*`: inside Local environment's
    `tools/kore/src/local/**`; it calls this domain's resolver.
  - `registry-name*` in `config/` and `images/`: Images' ([The local registry is reached by name, and its port-forward is retired](../images/decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md)).
  - `config/platform-claims*` and its XRD spec: Suborg tenancy's Organization
    API.
  - The `platform-domain-*` specs that test another domain's rule: listener
    sets (Name serving), suborg network (Suborg tenancy), database routes
    (Data services), the OTLP route (Telemetry) and the service class ([Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md)).
  - `diagnostics/run-time-check*`, `token-secret-check*` and
    `registry-name-check*`: the Kore CLI's doctor.
  - `platform/external-dns-token*`: Secrets' rotation marker.
  - The agents VM's `kore-platform-dns` templates and the `tailnet` stack:
    Host and node's. `infra/tofu/validate-stacks.sh`,
    `infra/tofu/modules/README.md` and `integration/diagnostics/tofu-stack.spec.ts`,
    which serve every stack.
  - The cert-manager objects in the Gatekeeper suites: Admission policy's.
  - `docs/operations/trust-and-rotation.md`, which several domains share.
  - `infra/charts/platform-config/templates/wildcard-certificate.yaml`:
    Operator portal and GitOps' `platform-config/**` (context map).
  - `infra/environments/local/**`, including its `external-dns.yaml` and
    `platform-dns.yaml`: Local environment's (context map).
  - `readiness-certificate*` and `readiness-issuer*`, and the rest of the
    `readiness*` family: the catalog engine's (context map).
  - `gateway-proof*`, `gateway-cluster*` and `gateway.live.spec.ts`: no
    charter claims them today; see the open questions.
- Straddling: the glob below sits in a wider path that other domains own in
  part. It is a carve-out for them, listed as a follow-up on this charter's
  pull request:
  - `security/trust*`, `local-ca-trust*` and `cloudflare-token*`: the
    `security` code domain already straddles Secrets, Data protection and
    recovery, and Signals and alerts.
- Dropped from the globs above and kept as next-to lines, not claimed here:
  `wildcard-certificate.yaml` (Operator portal and GitOps), the local
  `external-dns.yaml` and `platform-dns.yaml` (Local environment),
  `readiness-certificate*` and `readiness-issuer*` (catalog engine), and the
  opt-in Gateway proof (open question below).

## Capability requests

Names and certificates files requests against:

- **Secrets:** the external-dns consumer rolled on token rotation (#1998).
- **Signals and alerts:** the registration expiry alert on the one
  notify-only path (#1622, #2067).
- **Host and node:** the DNS node port published on the vps tailnet address,
  and the host-address ConfigMap the platform DNS reads (#1645; Host and
  node's charter already offers to write it).

Not filed yet: port 80 on the External Gateway for HTTP-01, which #1678 waits
on (concept #1482). It rests on [A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md) (accepted on #2633) and [vps has an internal Gateway on the tailnet and an external Gateway on public 443](../name-serving/decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md)
(`proposed`), so it is filed against Name serving and Host and node once #2551
decides [vps has an internal Gateway on the tailnet and an external Gateway on public 443](../name-serving/decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md).

Requests filed against Names and certificates: Name serving (#1634, #1636,
#1673, #2553, #2554), Local environment ([Local names resolve through platform DNS and one loopback entry point](decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md)) and Names serve on vps, per
the context map. This charter answers #2554 by its first path: the
organizations' zones are the capability `organization-zones`, with Name
serving's two readers among its products. It answers #2553 in part:
`default-host-certificate` is offered, with `name-serving` among its products,
and the split itself stays #2553's.

Capabilities found while drafting this charter are filed as requests against
this domain:

- #2633, answered on 2026-11-30: the owner accepted [Local names resolve through platform DNS and one loopback entry point](decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md), [Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md), [A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md), [Internal names resolve through the platform DNS on the tailnet by split DNS](decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md), [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md), [external-dns publishes route records for the external Gateway behind external-dns](decisions/0162-external-dns-publishes-route-records-for-the-external-gateway-behind-external-dns.md), [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md) and [The platform domain is a run-time value and the repository holds a placeholder](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md)
  as written, so the platform DNS, ACME, route
  records, the Cloudflare zone and the run-time domain enter the capability
  list.

## Open questions

- **Do delegated zones stay?** [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md) (accepted) decides that organizations
  bring domains by delegation, with a delegation check and a seven-day grace.
  None of it is built, and [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md) (accepted on #2633) retires it for vps.
- **When does the platform domain go on the Public Suffix List?** [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md)
  submits it before outside tenants are admitted. It waits on the purchase
  (#2115, #2609).
- **Who owns the opt-in Gateway proof?** `gateway-proof*`, `gateway-cluster*`
  and `gateway.live.spec.ts` check this domain's Gateway certificate and Secret
  together with the Gateway. The context map gives Gateways to Name serving,
  and Name serving's charter leaves the proof unclaimed until its route check
  is split out. This charter no longer claims it either, so no charter owns it
  today. It is not claimed here; it goes to the owner as an [Product scope and architecture reach the owner as researched, challenged briefs](../../decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md) brief.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Issue the local TLS certificate before installing the Gateway](decisions/0013-local-tls-before-gateway.md),
[Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md),
[The local domain is kore.internal and kore.local stays a deprecated alias](decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md)
and
[The kore.local listener and the 8443 mapping are removed](decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md)
(`accepted`);
[Local names resolve through platform DNS and one loopback entry point](decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md),
[Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md),
[A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md),
[Internal names resolve through the platform DNS on the tailnet by split DNS](decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md),
[cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md),
[external-dns publishes route records for the external Gateway behind external-dns](decisions/0162-external-dns-publishes-route-records-for-the-external-gateway-behind-external-dns.md),
[One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md)
and
[The platform domain is a run-time value and the repository holds a placeholder](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md)
(all accepted on #2633, 2026-11-30). They move into `decisions/` here with #2443. [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md), which
binds cert-manager with the Gateway API, the mesh and identity, stays
platform-wide, and [The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md), which decides the in-cluster CA, is Host and
node's.
