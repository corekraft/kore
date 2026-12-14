---
status: active
summary: The capabilities Names and certificates offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the platform DNS, ACME, route records, the Cloudflare zone and the run-time domain are decided by ADRs the owner accepted on #2633; the parts those ADRs defer are under "Not yet a capability".
last-verified: 2026-11-30
capabilities:
  [
    {
      id: local-ca-trust,
      title: The local CA trusted on the host and in the cluster by an explicit kore trust install,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: kore trust install has set up host trust and the local issuer since “Issue the local TLS certificate before installing the Gateway” (2026-09-30), before “Live proof gates activation, not merge” put changes behind flags; it changes the developer's machine only when the operator runs it",
      products: [names-certificates, local-environment, name-serving],
      items: [],
      decided-by: [13, 6],
      environments: {},
    },
    {
      id: local-gateway-certificate,
      title: The platform Gateway's certificate issued in its own release before the Gateway waits,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: the kore-local-tls release has run since “Issue the local TLS certificate before installing the Gateway” (2026-09-30), before “Live proof gates activation, not merge” put changes behind flags; the Gateway cannot be Programmed without it",
      products:
        [names-certificates, name-serving, local-environment, catalog-engine],
      items: [],
      decided-by: [13],
      environments: {},
    },
    {
      id: in-cluster-ca,
      title: An internal root CA that cert-manager creates inside the vps cluster under local's issuer names,
      status: proven,
      flag: in-cluster-ca,
      products: [names-certificates, host-node, name-serving, names-on-vps],
      items: [],
      decided-by: [142],
      environments: {},
    },
    {
      id: organization-zones,
      title: Each organization's default and internal zones under its environment's platform domain,
      status: decided,
      flag: none,
      flag-reason: "A derivation from the environment's one platform field that every chart reads; what renders from a zone is gated by its readers' flags, platform-organization-service-apis and platform-hostname-ownership",
      products:
        [
          names-certificates,
          name-serving,
          suborgs,
          suborg-sandbox,
          names-on-vps,
        ],
      items: [2554, 1629],
      decided-by: [42],
      environments: {},
    },
    {
      id: default-host-certificate,
      title: A certificate for each delivered service's default host from the environment's issuer,
      status: decided,
      flag: none,
      flag-reason: "Rides App release pipeline's delivery path, which platform-argocd-delivery gates: the workload chart renders no Certificate unless the delivery ApplicationSet sets ingress.host, so no second flag guards it",
      products:
        [
          names-certificates,
          name-serving,
          golden-path,
          app-release,
          ship-an-app,
        ],
      items: [2553],
      decided-by: [42, 6],
      environments: {},
    },
    {
      id: local-platform-domain,
      title: The local platform domain is kore.internal with one host entry point on 443 and no kore.local alias,
      status: decided,
      flag: none,
      flag-reason: "One overlay value, platform.domain, moved by an expand (#1684) and a contract (#1217), each proven live (#1686, #1216); no flag guards a domain name, and the resolver and entry point it relies on ride platform-dns, “Local names resolve through platform DNS and one loopback entry point”'s flag",
      products: [names-certificates, local-environment, name-serving, images],
      items: [1217, 1686, 1216],
      decided-by: [175, 176],
      environments: {},
    },
    {
      id: platform-dns-host-resolver,
      title: The platform DNS and the host resolver answer the platform zone on loopback,
      status: proven,
      flag: platform-dns,
      products: [names-certificates, local-environment, name-serving],
      items: [],
      decided-by: [132],
      environments: {},
    },
    {
      id: pod-platform-names-and-local-ca,
      title: Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap,
      status: proven,
      flag: platform-dns,
      products: [names-certificates, local-environment, name-serving],
      items: [],
      decided-by: [135],
      environments: {},
    },
    {
      id: internal-names-on-the-tailnet,
      title: Internal names resolve on the vps tailnet through split DNS to the platform DNS,
      status: proven,
      flag: platform-dns,
      products: [names-certificates, host-node, names-on-vps],
      items: [1645],
      decided-by: [158],
      environments: {},
    },
    {
      id: acme-certificates,
      title: ACME certificates with DNS-01 wildcards per suborg and HTTP-01 for each foreign name,
      status: proven,
      flag: acme-dns01,
      products:
        [names-certificates, name-serving, host-node, names-on-vps, suborgs],
      items: [1624, 1640, 1678],
      decided-by: [157, 161],
      environments: {},
    },
    {
      id: route-records-by-external-dns,
      title: external-dns publishes route records for the external Gateway in the one zone,
      status: decided,
      flag: external-dns,
      products: [names-certificates, name-serving, host-node, names-on-vps],
      items: [1625],
      decided-by: [162],
      environments: {},
    },
    {
      id: platform-zone-and-fixed-records,
      title: The platform domain is one Cloudflare zone with fixed records owned by OpenTofu and route records owned by external-dns,
      status: decided,
      flag: none,
      flag-reason: "A person applies the cloudflare stack from their own machine and CI runs only its offline validation, so no flag guards it; route records ride external-dns's flag (“One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records”)",
      products: [names-certificates, host-node, names-on-vps],
      items: [1623],
      decided-by: [163],
      environments: {},
    },
    {
      id: run-time-platform-domain,
      title: The platform domain is a run-time value and the repository holds a placeholder,
      status: decided,
      flag: none,
      flag-reason: "One run-time variable read in one place; a mutation that needs the real domain refuses while the placeholder is in force, so no flag guards the value itself (“The platform domain is a run-time value and the repository holds a placeholder”)",
      products: [names-certificates, host-node, names-on-vps],
      items: [],
      decided-by: [164],
      environments: {},
    },
  ]
---

# Names and certificates capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## local-ca-trust

`kore trust install --environment local` is the one trust-changing step for
local. It runs `mkcert -install` when the mkcert root is not yet trusted on the
developer's machine, copies the root into the cluster as
`cert-manager/kore-local-ca-key-pair`, and applies the `kore-local-ca`
ClusterIssuer that signs with it (`tools/kore/src/security/trust.ts`). It
refuses any environment that is not a local k3d one. Before a run waits on a
certificate, the issuer preflight (`readiness-issuer.ts`) checks the
ClusterIssuer is Ready; a missing one names `kore trust install`.

- **Decided by**
  [Issue the local TLS certificate before installing the Gateway](decisions/0013-local-tls-before-gateway.md#decision)
  (accepted): "Host trust and the local issuer are set up by an explicit,
  trust-changing `kore trust install --environment local` operation", and
  [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md#decision)
  (accepted, platform-wide): "Locally it uses a CA established with mkcert".
- **Flag:** none. It is older than flags, and it changes the developer's
  machine only when the operator runs it.
- **Products:** Names and certificates itself; Local environment, whose
  `kore local up` needs the issuer; Name serving, whose listener presents a
  certificate it signs.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## local-gateway-certificate

The `kore-local-tls` release, the `platform-certificate` chart, renders the
Gateway's `Certificate` for the platform host from `issuer.name`. Its
readiness waits until the Certificate is Ready and its Secret holds `tls.crt`
and `tls.key`, and prints neither. `kore-platform-config` depends on
`kore-local-tls` in the catalog, so the Gateway is created only after its
certificate exists. The opt-in proof (`npm run test:live:gateway`,
`gateway-proof.ts`) checks the Gateway, the certificate and the Secret
together.

- **Decided by**
  [Issue the local TLS certificate before installing the Gateway](decisions/0013-local-tls-before-gateway.md#decision)
  (accepted): "The certificate has its own catalog release, `kore-local-tls`"
  and "`kore-platform-config` depends on `kore-local-tls`".
- **Flag:** none. The release is older than flags, and the Gateway cannot be
  Programmed without it.
- **Products:** Names and certificates itself; Name serving, whose Gateway
  presents it; Local environment; the catalog engine, which orders the two
  releases.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## in-cluster-ca

With `in-cluster-ca` on, the `platform-certificate` chart renders a
`SelfSigned` ClusterIssuer (`kore-local-selfsigned`), a CA Certificate
`kore-local-ca` in the `cert-manager` namespace (ECDSA P-256, ten years, key
rotation `Never`) whose Secret is `kore-local-ca-key-pair`, and the
`kore-local-ca` ClusterIssuer that signs with it. The names match local's, so
every chart that defaults to `kore-local-ca` works unchanged. `kore validate`
refuses the flag on a k3d environment, where `kore trust install` already owns
the issuer.

- **Decided by**
  [The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#decision)
  (accepted): "The CA is made by cert-manager in the cluster, so its key never
  leaves it." [The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md) is Host and node's ADR (`classification.yaml`); the chart
  it renders is this domain's.
- **Flag:** `in-cluster-ca`, an environment flag that applies to vps and
  managed-example, off in both. It never retires.
- **Products:** Names and certificates itself; Host and node, whose vps
  overlay turns it on; Name serving, whose Gateways present what it signs;
  Names serve on vps.
- **Items:** none open. #1673 (a sandbox suborg's internal certificate from
  the in-cluster CA) is Name serving's.
- **Environments:** none activated.

## organization-zones

Every organization has a default zone, `<organizationId>.<platform domain>`,
and an internal zone, `<organizationId>.<internal domain>`. The platform domain
is the environment's one `platform.domain` field; the internal domain is the
platform domain on a one-domain platform and `internal.<platform domain>` with
an external Gateway (`tools/kore/src/config/platform-domain.ts`). The
`Organization` object's `spec.zone` defaults to the default zone, and a suborg
states its internal zone in its record, which `internal-zone.ts` checks in
`kore validate`. Name serving's default host and hostname-ownership audit read
these zones.

Decided and not built: organizations bringing their own domains by
delegation, the `Organization` API's delegation check, the seven-day grace for
a lapsed delegation, and the platform domain on the Public Suffix List before
outside tenants are admitted. [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md) (accepted on #2633) retires delegation
for vps.

- **Decided by**
  [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md#decision)
  (accepted): "Every organization gets one default zone", and its refinement by
  spec #1612 (#1629): "every organization also owns an internal zone".
- **Flag:** none. The zones are a derivation every chart reads; what renders
  from them is gated by their readers' flags, `platform-organization-service-apis`
  and `platform-hostname-ownership`.
- **Products:** Names and certificates itself; Name serving, whose
  `service-default-hostname` and `hostname-ownership-audit` read the zones
  (#2554); Suborg tenancy, whose Organization API holds them; A suborg is a
  safe sandbox; Names serve on vps.
- **Items:** #2554 (Name serving's request for this capability, answered by
  this list) and #1629 (the internal zone, closed).
- **Environments:** none activated; it has no flag.

## default-host-certificate

A delivered service's default host, `<service>.<organization>.<platform domain>`,
gets a cert-manager `Certificate` named `<service>-tls`, for that one host,
from the ClusterIssuer the delivery hands the chart (`kore-local-ca` by
default). The golden-path workload chart renders it from
`templates/certificate.yaml`, beside Name serving's Gateway and route in
`ingress.yaml`; #2553 moved it into a template this domain owns, rendering the
same object.

- **Decided by**
  [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md#consequences)
  (accepted): "Every new service gets DNS and a certificate without a manual
  DNS change by the organization", and
  [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md#decision)
  (accepted, platform-wide): "cert-manager provides the `Certificate` contract
  everywhere".
- **Flag:** none. It rides `platform-argocd-delivery`, App release pipeline's
  flag: nothing renders without `ingress.host`, which only the ApplicationSet
  sets.
- **Products:** Names and certificates itself; Name serving, whose
  `service-default-hostname` listener presents it; Golden-path app kit, whose
  chart holds the template; App release pipeline, whose ApplicationSet sets
  the host; Ship an app from push to flag-on.
- **Items:** #2553 (split the certificate out of `ingress.yaml`).
- **Environments:** none activated; it has no flag.

## local-platform-domain

The local overlay declares `platform.domain: kore.internal` and no
`platform.deprecatedAlias`; an overlay that still declares the alias fails
validation, naming the field. Local service names are
`<service>.platform.kore.internal`. `kore dns install` writes one resolver file,
for `kore.internal`. The host reaches the platform Gateway on 443 through one
constant, `gatewayEntryPort`, and no 8443 mapping is published. The release
lock keeps `registry.kore.local:30500`, which only a release moves.

- **Decided by**
  [The local domain is kore.internal and kore.local stays a deprecated alias](decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md#decision)
  (accepted), the expand step, and
  [The kore.local listener and the 8443 mapping are removed](decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision)
  (accepted), the contract step.
- **Flag:** none. One overlay value moved by an expand (#1684) and a contract
  (#1217), each proven live (#1686, #1216). The resolver and the 443 entry
  point ride `platform-dns`, [Local names resolve through platform DNS and one loopback entry point](decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md)'s flag, on in local after idea 0051.
- **Products:** Names and certificates itself; Local environment, whose
  overlay and k3d mappings carry it; Name serving, whose listeners carry the
  name; Images, whose registry name derives from it.
- **Items:** #1217 (the contract), #1686 (the expand step's live proof) and
  #1216 (the 8443 migration's live run), all closed.
- **Environments:** none activated; it has no flag.

## platform-dns-host-resolver

The platform DNS is a pinned, local-only DNS server in the cluster. It answers
the platform zone with the loopback address, and an empty answer for IPv6, over
UDP and TCP on a loopback port the k3d mapping publishes. The resolver file for
the zone, which `kore dns install` writes, points the host at it. Built behind
`platform-dns`, on in local after idea 0051's live run (#1210, closed).

The entry point on 443 and the names are `local-platform-domain`'s. The
registry, database and telemetry names are not part of this capability; see
"Not yet a capability".

- **Decided by**
  [Local names resolve through platform DNS and one loopback entry point](decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md#decision)
  (accepted on #2633): "A pinned, local-only DNS server in the cluster answers
  the zone with the loopback address", and the host resolver file that
  `kore dns install` writes.
- **Flag:** `platform-dns`, which applies to local, vps and managed-example. The
  resolver file is a second host change beside `kore trust install`, and
  `kore doctor` reports both.
- **Products:** Names and certificates itself; Local environment, whose k3d
  mapping publishes the port; Name serving, whose listeners carry the names.
- **Items:** none open (#1210 is closed).
- **Environments:** on in local after idea 0051's live run; no other environment
  is named here.

## pod-platform-names-and-local-ca

The `platform-dns` chart owns the k3s `kube-system/coredns-custom` ConfigMap.
Its `platform.override` key rewrites the platform zone to the Gateway Service's
DNS name, so a pod resolves a platform name to the Gateway. kore applies a
`kore-local-ca` ConfigMap in the portal's namespace, holding the local CA's
public certificate and the cluster CA bundle, which the sign-in proxy and the
backend read. Built behind `platform-dns`; both render only while it is on.

- **Decided by**
  [Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md#decision)
  (accepted on #2633): "The `platform-dns` chart renders it, only with the
  `platform-dns` flag on, and no other chart may."
- **Flag:** `platform-dns`. Turning it on changes the portal's pod template,
  so the portal restarts once.
- **Products:** Names and certificates itself; Name serving, whose Gateway the
  rewrite reaches; Local environment, whose overlay turns the flag on.
- **Items:** none open.
- **Environments:** as for `platform-dns-host-resolver`.

## internal-names-on-the-tailnet

On vps the platform DNS answers the internal zone on UDP and TCP 53 on the
tailnet address only. The answer address comes from the `kore-host-addresses`
ConfigMap that Ansible writes, and `kore platform up` checks that one internal
name resolves over the tailnet, failing with the console step if it does not.
The one Tailscale
console entry that sends the zone to the node is the owner's, documented in
`infra/hosts/vps/README.md`. The vps answer is #1645, open.

- **Decided by**
  [Internal names resolve through the platform DNS on the tailnet by split DNS](decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md#decision)
  (accepted on #2633): "The platform DNS answers UDP and TCP 53 on the tailnet
  address, through a node port", and the one owner step in the console.
- **Flag:** `platform-dns`, which applies to vps.
- **Products:** Names and certificates itself; Host and node, which owns the
  tailnet address and the Ansible mapping; Names serve on vps.
- **Items:** #1645 (open).
- **Environments:** the vps answer is not yet live; #1645 is its item.

## acme-certificates

A name under the platform domain takes a per-suborg wildcard,
`*.<suborg>.<domain>` and `*.<suborg>.internal.<domain>`, through a DNS-01
challenge through Cloudflare. Each foreign name takes its own HTTP-01
certificate, through the external Gateway's port 80. The issuers start on Let's
Encrypt staging, and certificates move to production only after a recorded
outcome. Built behind `acme-dns01` and `acme-issuers`, off everywhere. The vps
proof is #1624, the production issuers are #1640 and the foreign names are
#1678, all open. #1679 (the per-suborg wildcards) is closed.

- **Decided by**
  [A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md#decision)
  (accepted on #2633): "External names use HTTP-01, internal names use DNS-01";
  and
  [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md#decision)
  (accepted on #2633): "A flag, `acme-dns01`, vps only."
- **Flag:** `acme-dns01`, vps only. `acme-issuers` requires it and renders the
  staging and production issuers; `acme-production` moves certificates to
  production behind its own recorded outcome.
- **Products:** Names and certificates itself; Name serving, whose listeners
  present the certificates; Host and node; Names serve on vps; Suborg tenancy,
  whose suborgs get the wildcards.
- **Items:** #1624, #1640 and #1678 (open).
- **Environments:** off everywhere.

## route-records-by-external-dns

external-dns writes the A records of the external Gateway's routes into the one
platform zone, each with a TXT ownership record, with a 300-second TTL and the
proxy off. It filters to the platform domain, excludes the internal zone, and
runs `upsert-only` at first, so it never deletes. Built behind `external-dns`,
off everywhere. The local proof uses the in-memory provider; the vps proof is
#1625, open.

- **Decided by**
  [external-dns publishes route records for the external Gateway behind external-dns](decisions/0162-external-dns-publishes-route-records-for-the-external-gateway-behind-external-dns.md#decision)
  (accepted on #2633): "A new catalog component behind the flag `external-dns`",
  with its scope and its `upsert-only` first policy.
- **Flag:** `external-dns`, which applies to local, vps and managed-example and
  requires `external-gateway`. Local runs the in-memory provider and vps the
  Cloudflare one.
- **Products:** Names and certificates itself; Name serving, whose external
  Gateway's routes it reads; Host and node; Names serve on vps.
- **Items:** #1625 (open).
- **Environments:** off everywhere.

## platform-zone-and-fixed-records

The platform domain is one Cloudflare zone, imported into the `cloudflare`
OpenTofu stack and not created by it. OpenTofu owns the zone's DNSSEC and its
fixed records: the apex, CAA and a mail set that is anti-spoofing only (a null
MX, `v=spf1 -all` and a `p=reject` DMARC). external-dns owns the route records,
each with an ownership TXT record, and never edits a record without one. Every
record is IPv4 with a 300-second TTL. A person applies the stack, with no
backend, and the owner makes the Cloudflare tokens by hand. The stack and the
owner's token wizard are built. The refinement pointers on [Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md) and [The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)
are #1623, open.

- **Decided by**
  [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md#decision)
  (accepted on #2633): "The platform domain is one Cloudflare zone", and
  "Delegation is retired for vps".
- **Flag:** none. The stack is applied by hand from the owner's machine, and
  its route records ride `external-dns`.
- **Products:** Names and certificates itself; Host and node, which owns the
  account-level OpenTofu state; Names serve on vps.
- **Items:** #1623 (open).
- **Environments:** none activated; the stack is applied by a person.

## run-time-platform-domain

The variable `KORE_PLATFORM_DOMAIN` overrides `platform.domain` for vps, and
only `platformPlan()` reads it. The overlay keeps the placeholder
`kore.internal`. A mutating command refuses while the placeholder is in force
and `external-dns` or `acme-dns01` is on, and names the variable. `kore doctor`
reports whether the domain is the placeholder or set, and never prints a set
value. The host's public and tailnet addresses and the zone id are run-time
values too. Built in `run-time-domain.ts` and `run-time.ts`.

- **Decided by**
  [The platform domain is a run-time value and the repository holds a placeholder](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md#decision)
  (accepted on #2633): "The variable `KORE_PLATFORM_DOMAIN` overrides
  `platform.domain` for the vps environment, and only `platformPlan()` reads it."
- **Flag:** none. No flag guards the value; the refusal is part of the mutating
  commands.
- **Products:** Names and certificates itself; Host and node; Names serve on vps.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## Not yet a capability

These parts are built, planned or open, and no decision covers them yet. Either
an accepted ADR defers them, or they are left for a later decision. A part
enters the capability list only when a decision covers it ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

- **The registration expiry check** ([One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md), Domain lifecycle). A notify-only
  check of the registration's expiry, read from RDAP, and its route to the
  contact point. It is a work item, unverified upstream, behind
  `domain-expiry-alert`, which is off. #1622 and #2067 are open.
- **The mail provider** ([One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md)). The anti-spoofing mail set stands until the
  owner picks a provider, which is a later change to the stack.
- **The CAA account binding** ([One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md)). CAA names Let's Encrypt now, and gains
  the account binding after the first ACME account exists.
- **External-dns in `sync`** ([external-dns publishes route records for the external Gateway behind external-dns](decisions/0162-external-dns-publishes-route-records-for-the-external-gateway-behind-external-dns.md)). The first activation runs
  `upsert-only`. A later, separately flagged change flips to `sync` after a live
  run, and deleting a public name waits for its own outcome.
- **The port 80 fallback for a foreign name** ([cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md), left open). If port 80
  is refused, the fallback, a CNAME from the foreign owner that delegates
  `_acme-challenge` to the platform zone, is not decided. #1678 waits on it.
- **The leak guard** ([The platform domain is a run-time value and the repository holds a placeholder](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md)). An audit-mode guardrail that warns when a write
  carries the domain's value. [The platform domain is a run-time value and the repository holds a placeholder](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md) calls it "a work item and a guardrail
  request, not part of this decision".
- **The internal zone after the domain exists** ([Internal names resolve through the platform DNS on the tailnet by split DNS](decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md)). Before the domain
  exists the zone is `kore.internal`; after it, `internal.<domain>`, with one
  console change. The vps answer does not use that zone name before then.
- **Registry, database and telemetry names through the entry point** ([Local names resolve through platform DNS and one loopback entry point](decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md),
  "Beyond the web names"). Their flags, such as `registry-by-name` (pending),
  and the retirement of their port forwards are not part of
  `platform-dns-host-resolver`.
- **ACME certificates on kore-nonprod and kore-prod**, from
  [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01, amendment of 2026-12-12](decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md#amendment-2026-12-12-nonprod-and-prod).
  The names lead proposed it on [Record the public name decisions for nonprod and prod](https://github.com/corekraft/kore/issues/5162). The flag `acme-dns01` applies to both clusters.
  Each cluster has its own token Secret and its own wildcard. The flag stays off
  in every overlay until its own proof. vps and both clusters share one issuance
  budget.
- **The platform domains of kore-nonprod and kore-prod**, from
  [The platform domain is a run-time value and the repository holds a placeholder, amendment of 2026-12-12](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md#amendment-2026-12-12-nonprod-and-prod).
  The names lead proposed it on [Record the public name decisions for nonprod and prod](https://github.com/corekraft/kore/issues/5162). The domains are `nonprod.corekraft.ca` and
  `corekraft.ca`. Their overlay changes decide whether the nonprod and prod
  overlays name them in git.
