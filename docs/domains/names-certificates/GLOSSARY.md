---
status: active
summary: The terms Names and certificates uses in its own sense, from the platform domain, its zones and the run-time value to the local and in-cluster CAs, issuers, ACME challenges, the platform DNS, the resolver file and the records external-dns writes; shared terms link to the context map.
last-verified: 2026-11-30
---

# Names and certificates glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the app model's service, suborg and app record, the flag terms
(feature flag, environment flag, flag manifest, proof run), and the delivery
loop's safety pattern. A word with another meaning elsewhere is listed as a
pair under
[Terms with two meanings](../terms-with-two-meanings.md): this
domain reads _domain_ as a bought DNS domain (the _platform domain_ or a
_foreign domain_), not as a group of capabilities or a code domain, and
_Gateway_ in Name serving's sense.

Name serving and Suborg tenancy read the _internal zone_ and the _default zone_
with this domain's meaning. They are shared-term candidates for #2573 and stay
defined below until it decides (see [Open questions](#open-questions)). The
terms below that the context map's
[shared domain terms](../context-map.md#from-names-and-certificates) hold link
to it and keep its meaning, without a second definition.

**Platform domain**:
As defined in the context map's
[shared domain terms](../context-map.md#from-names-and-certificates); this
domain keeps that meaning. The environment's `platform.domain` field names it,
and locally it is `kore.internal` ([The local domain is kore.internal and kore.local stays a deprecated alias](decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md)).
_Avoid_: Root domain, base domain

**Placeholder domain**:
The non-resolving domain a managed environment's overlay declares in place of
the **Platform domain**, so validation and every test run without a real name.
_Avoid_: Fake domain, dummy domain

**Run-time value**:
As defined in the context map's
[shared domain terms](../context-map.md#from-names-and-certificates); this
domain keeps that meaning. The **Platform domain** is one on vps ([The platform domain is a run-time value and the repository holds a placeholder](decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md),
accepted on #2633).
_Avoid_: Local config, env override

**Default zone**:
`<organizationId>.<platform domain>`: the zone every organization gets before
it brings any domain, and the zone its services' default hosts sit in ([Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md)).
The `Organization` object's `spec.zone` defaults to it.
_Avoid_: Default domain, org subdomain

**Delegated zone**:
A zone, a whole domain or a subdomain, that an organization hands to the
platform's DNS with NS records, so the platform writes records in it; a working
delegation is the proof of control ([Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md)). Decided, not built; [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md)
(accepted on #2633) retires it for vps.
_Avoid_: Custom domain, verified domain

**Internal domain**:
The domain internal names sit under: the **Platform domain** on a one-domain
platform, and `internal.<platform domain>` with an external Gateway (spec
#1612).
_Avoid_: Private domain, tailnet domain

**Internal zone**:
`<organizationId>.<internal domain>`: the name an organization owns under the
**Internal domain**, beside its **Default zone**, so suborg `api` owns
`api.internal.example.com` on a platform with an external Gateway. On a
one-domain platform the internal zone is the default zone. A suborg states its
internal zone in its record, as it states its zone; the two never coincide
where the domains differ.
_Avoid_: Private zone, tailnet zone

**Foreign domain**:
Any domain other than the platform domain, including one the owner owns. The
platform serves a name under it once a certificate challenge proves its DNS
points here, and never writes its DNS or holds a credential for it ([A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md)
and 0163, accepted on #2633).
_Avoid_: Custom domain, external domain

**Foreign name**:
As defined in the context map's
[shared domain terms](../context-map.md#from-names-and-certificates); this
domain keeps that meaning. Its proof is an **HTTP-01 challenge** ([A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md),
accepted on #2633).
_Avoid_: External domain, custom domain

**Local CA**:
The mkcert root that `kore trust install` trusts on the developer's machine and
copies into the local cluster as `kore-local-ca-key-pair`, behind the
`kore-local-ca` **Issuer** ([Issue the local TLS certificate before installing the Gateway](decisions/0013-local-tls-before-gateway.md)). It is valid only for a local k3d
environment.
_Avoid_: Dev CA, self-signed certificate

**In-cluster CA**:
The root that cert-manager creates inside the vps cluster with
`in-cluster-ca` on, under the **Local CA**'s names, so its key never leaves the
cluster ([The vps environment targets the persistent k3s node as a managed cluster](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)).
_Avoid_: vps CA, platform root

**Host trust**:
What `kore trust install` changes on the developer's machine: the **Local
CA** in the system trust store. It is the one explicit, confirmed step that
changes it.
_Avoid_: Trust setup, certificate install

**Issuer**:
A cert-manager ClusterIssuer that signs certificates: `kore-local-ca` from the
**Local CA** or the **In-cluster CA**, or an ACME issuer. The environment picks
it; an app's chart names none ([Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md)).
_Avoid_: CA, signer

**Staging issuer**:
The ACME **Issuer** against Let's Encrypt's staging service, which every ACME
path starts on; a recorded outcome moves it to the **Production issuer** ([A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md) and [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md),
accepted on #2633).
_Avoid_: Test issuer, fake issuer

**Production issuer**:
The ACME **Issuer** against Let's Encrypt's production service, whose
certificates browsers trust and whose failures count against rate limits.
Certificates move to it behind `acme-production` (#1640).
_Avoid_: Live issuer, real issuer

**DNS-01 challenge**:
An ACME proof of control made by writing a TXT record in the zone through the
DNS provider. The platform uses it for its own zone, including wildcards ([cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md),
accepted on #2633).
_Avoid_: DNS validation, TXT proof

**HTTP-01 challenge**:
An ACME proof of control made by serving a token over port 80 at the name. The
platform uses it for each **Foreign name**, one certificate per name ([A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md),
accepted on #2633).
_Avoid_: HTTP validation, web proof

**Suborg wildcard**:
The two certificates one suborg's names are served with,
`*.<suborg>.<platform domain>` and `*.<suborg>.internal.<platform domain>`,
issued by **DNS-01 challenge** ([cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md), accepted on #2633).
_Avoid_: Org certificate, shared certificate

**Platform wildcard**:
The platform organization's wildcard certificate, `kore-platform-wildcard`
in `kore-system`, which the shared Gateway's wildcard listener presents
(`wildcard-certificate.yaml`, [Local names resolve through platform DNS and one loopback entry point](decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md)).
_Avoid_: Shared certificate, gateway certificate

**Default-host certificate**:
The certificate `<service>-tls` for one service's default host, from the
environment's **Issuer** ([Bring organization domains by delegation, with one platform default zone each](decisions/0042-organization-domains-by-delegation.md)).
_Avoid_: Service certificate, app TLS

**Platform DNS**:
The pinned DNS server in the cluster that answers the platform's zone, on
loopback locally and, once #1645 lands, on the tailnet address on vps, and owns the
`coredns-custom` rewrite pods resolve through ([Local names resolve through platform DNS and one loopback entry point](decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md), [Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md) and [Internal names resolve through the platform DNS on the tailnet by split DNS](decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md),
accepted on #2633; flag `platform-dns`).
_Avoid_: Cluster DNS, CoreDNS

**Resolver file**:
The one host file `kore dns install` writes on macOS,
`/etc/resolver/<platform domain>`, pointing the host's lookups for the platform's zone at the **Platform DNS**.
Only a file carrying kore's first line is kore's.
_Avoid_: Hosts entry, DNS config

**Split DNS**:
The tailnet setting that sends lookups for the **Internal zone** to the
**Platform DNS**, made once by the owner in the Tailscale console ([Internal names resolve through the platform DNS on the tailnet by split DNS](decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md),
accepted on #2633).
_Avoid_: Conditional forwarding, private DNS

**Deprecated alias**:
`kore.local`, the local domain before `kore.internal`. [The local domain is kore.internal and kore.local stays a deprecated alias](decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md) kept it as one
bare listener; [The kore.local listener and the 8443 mapping are removed](decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md) removed it, and an overlay that still declares it fails
validation.
_Avoid_: Old domain, legacy name

**Entry port**:
The one host port a probe or readiness check reaches the platform Gateway on:
443, the constant `gatewayEntryPort` ([The kore.local listener and the 8443 mapping are removed](decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md)). The Gateway's in-cluster
listener port is a different number no host reaches.
_Avoid_: Gateway port, host port

**Fixed record**:
A DNS record the infrastructure code owns, such as the apex, the certificate
authority restriction or the mail records. The route controller never edits it.
_Avoid_: Static record, manual record

**Route record**:
A DNS record the route controller creates from a route's hostname and withdraws
only by its own ownership record. external-dns writes them ([external-dns publishes route records for the external Gateway behind external-dns](decisions/0162-external-dns-publishes-route-records-for-the-external-gateway-behind-external-dns.md),
accepted on #2633).
_Avoid_: App record, dynamic record

**Ownership record**:
The TXT record that marks a route record as the route controller's. A record
without one is never edited by it.
_Avoid_: Registry record, marker record

**Registration expiry**:
The date the **Platform domain**'s registration lapses, read by RDAP; a notify
goes out under 30 days. Not yet a capability: a work item behind
`domain-expiry-alert` (#1622, #2067), listed under "Not yet a capability" in
CAPABILITIES.md.
_Avoid_: Domain expiry, renewal date

## Open questions

- **Internal zone and Default zone** are shared-term candidates for #2573.
  Name serving and Suborg tenancy read both with this domain's meaning, so they
  are not moved to the context map's
  [Shared terms](../context-map.md#shared-terms) here. The context map's
  [Internal zone](../context-map.md#shared-terms) says "public zone" where this
  domain says "Default zone"; #2573 decides the word and the move.
