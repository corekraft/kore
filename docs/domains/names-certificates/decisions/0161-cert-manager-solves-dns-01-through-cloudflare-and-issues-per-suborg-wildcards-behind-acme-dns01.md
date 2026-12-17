---
status: accepted
summary: Behind the flag acme-dns01, vps only, cert-manager gets a Let's Encrypt staging and a production ClusterIssuer that solve DNS-01 through Cloudflare for the platform zone, with the DNS-01 self-check pointed at public resolvers so the in-cluster rewrite cannot hide the challenge; platform names get per-suborg wildcard certificates, own-zone public names of external services get one DNS-01 certificate each, foreign names get HTTP-01 per-name certificates, and the first live proof uses staging then production under one outcome.
date: 2026-11-30
last-verified: 2026-12-17
---

# ADR 0161: cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01

Source: [#1483](https://github.com/corekraft/kore/issues/1483), decisions 5, 9 and 10 and the naming section of the owner interview record [#1478](https://github.com/corekraft/kore/issues/1478), and the answerer's reasoning on #1483 (2026-11-20)

Refines: [The vps environment targets the persistent k3s node as a managed cluster](../../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md) (no ACME issuer is used), [Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md) (the zone rewrite), [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md) (a new dark flag)

## Status

Accepted on 2026-11-30 by the owner on [issue #2633](https://github.com/corekraft/kore/issues/2633), as written. Proposed 2026-11-20.

## Context

[The vps environment targets the persistent k3s node as a managed cluster](../../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md) gives vps an in-cluster CA and no ACME issuer, because the cluster had no
public ingress. Record 5 revises that: the external Gateway has public 443, a real
domain and ACME. Record 9 and the naming section choose DNS-01 certificates, a
wildcard per suborg for internal names, and an ACME proof for a name under another
domain.

Two facts bear on the design. First, [Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md)'s `coredns-custom` rewrite sends
every name under the platform zone, in any query type, to the Gateway Service, so
cert-manager's DNS-01 self-check for `_acme-challenge.<name>` would be rewritten
and never see the TXT record: the order would hang. Second, Let's Encrypt allows 50
new certificates per registered domain per 7 days, with no override
(`letsencrypt.org/docs/rate-limits`), and a new suborg is an agent sandbox created
without approval (#1484).

## Decision

- **A flag, `acme-dns01`, vps only.** It needs a real zone, so no other overlay
  turns it on. It is off in every overlay and counts toward the vps "all on" set.
  With it on, kore passes the platform-certificate chart the real domain and the
  zone's Cloudflare solver; with it off nothing renders.
- **Two ClusterIssuers, staging and production.** One ACME issuer per directory,
  both solving DNS-01 for the platform zone through Cloudflare, selecting by
  `dnsZones` so they never handle another domain. The token is a Secret named
  `cloudflare-token` in `cert-manager`, never in git, applied through stdin, and
  separate from external-dns's. No ACME account email is configured or committed;
  if the owner wants expiry mail it arrives as a run-time variable.
- **The self-check bypasses cluster DNS.** The flag also sets cert-manager's DNS-01
  recursive nameservers to pinned public resolvers, with recursive-nameservers-only,
  in the chart values, so the rewrite stays and in-cluster callers keep reaching
  the Gateway by name. The live proof asserts both a Ready certificate and a pod
  lookup of the same name still returning the Gateway.
- **Certificate shape.** A name under the platform domain is served by a per-suborg
  wildcard (`*.<suborg>.<domain>`, DNS-01), so one issuance per suborg keeps the
  platform far under the cap and service names stay out of certificate
  transparency, except an own-zone public name of an external service, which the
  [amendment of 2026-12-10](#amendment-2026-12-10-own-zone-public-names) gives its
  own DNS-01 certificate. Internal names use the per-suborg internal wildcard under the same
  issuer. A foreign name gets one certificate per name by HTTP-01, because
  Kore never holds a credential for a zone it does not control; HTTP-01 needs port
  80 on the external Gateway, which is concept 4's firewall and listener change.
  Concept 4 owns the listeners; this decision states the issuance consequence.
- **What becomes public.** DNS-01 for the internal wildcard writes
  `_acme-challenge.<suborg>.internal.<domain>` TXT records into the public zone and
  certificate transparency lists `*.<suborg>.internal.<domain>`. So the rule is
  worded: no internal address or internal service name reaches public DNS. An
  own-zone public name of an external service does, as the amendment of
  2026-12-10 says. Suborg names do
  (the owner accepted this).
- **CAA and the issuer agree.** OpenTofu's CAA names the same CA, and gains the
  account binding after the first ACME account exists.
- **Order of the first live run.** Staging proves the internal suborg wildcard, the
  production issuer is added only after staging is Ready, and the one flag outcome
  records both. The in-cluster CA keeps its role for the registry and other
  non-public names (concept 4 settles the rest).
- **Issuance budget (#1679).** The platform chart renders, for each suborg in the
  Organization records, two Certificates: `*.<suborg>.<domain>` and
  `*.<suborg>.internal.<domain>`. Both reference `acmeDns01.certificateIssuer`, which
  is `letsencrypt-staging` until a staging Ready outcome is recorded, and no
  Certificate references production before then. Each new suborg is therefore two new
  certificates. Let's Encrypt allows 50 new certificates per registered domain per 7
  days, and every pair of the platform domain counts against that one domain, so the
  budget is 25 new suborgs per 7 days (2 issuances each, 50 in all). Renewals of an
  existing pair are not new certificates under that limit. A suborg with no
  Organization record has no name, so it costs nothing. A sandbox suborg (`spec.sandbox`
  true) is left out of this list too while acme-dns01 is on, so it gets neither Certificate and spends none of
  the budget; its internal certificate comes from the in-cluster CA, as
  [A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md)
  says ([#3162](https://github.com/corekraft/kore/issues/3162)).
- **Failure is an infrastructure event.** A revoked token or an unreachable
  Cloudflare stops new issuance and renewals; running certificates keep serving, and
  renewal starts 30 days before expiry. Notify-only alerts fire on a certificate not
  Ready or under 14 days to expiry. The readiness check lists the issuer only while
  the flag is on.

## Proof before the domain

None of this is provable without a zone. Pre-domain, only the chart's render and
the overlay validation are tested. Token scope, record writes and DNS-01 against
Let's Encrypt staging are proven after the domain exists.

## Consequences

- cert-manager's values gain DNS-01 settings under the flag, which changes the
  pod template once when the flag turns on.
- The flag needs the external Gateway for production use but the staging proof of
  the internal wildcard does not.

## Decided by the owner

On 2026-11-20 the owner accepted every recommendation:

- The CA is Let's Encrypt, staging first, named in CAA and in the issuers.
- Suborg names may appear publicly (the ACME TXT record and certificate
  transparency list `*.<suborg>.internal.<domain>`); no internal address or
  service name reaches public DNS.
- A full foreign hostname may appear in a public app record, so a foreign name
  is served with an HTTP-01 certificate of its own.

Still open, and concept 4's: if port 80 is refused, the fallback for a foreign
name is the foreign owner CNAME-delegating `_acme-challenge` to the platform
zone.

## Amendment, 2026-12-10: own-zone public names

While `service-listener-sets` is on, each own-zone public name of an external service gets its own DNS-01 Certificate, as [Services attach to the platform Gateways through ListenerSets and hostname claims](../../name-serving/decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md) says. Thus certificate transparency lists these service names. Internal names do not change.

## Amendment, 2026-12-11: the root organization platform

The root organization `platform` has no Organization record, so the suborg list has no entry for it. Its wildcards come from the same list as the others: the platform certificate takes `platform` once, with the names of the records. Argo CD delivery hands the same list, as [fix(delivery): give the acme-dns01 zone, suborgs and foreign names to kore-local-tls under Argo delivery](https://github.com/corekraft/kore/issues/4786) requires. While `suborg-tenancy`, `service-listener-sets` and `platform-hostname-ownership` are all on, `platform` gets only the outer wildcard, because the composition makes no wildcard for a root organization. No Gateway listener moves to these certificates.

## Amendment, 2026-12-12: nonprod and prod

Proposed on [Record the public name decisions for nonprod and prod](https://github.com/corekraft/kore/issues/5162) by the names lead. The owner has not accepted it yet.

- **Flag scope.** `acme-dns01` applies to kore-nonprod and kore-prod as well as to vps. The sentence "vps only" in the Decision no longer holds for it. The flag stays off in every overlay until its own proof.
- **Platform domains.** The platform domain of nonprod is `nonprod.corekraft.ca`, and the platform domain of prod is `corekraft.ca`. Each cluster has its own wildcard for its own platform domain, `*.platform.<domain>`, because a wildcard covers one label. The static listener of [vps has an internal Gateway on the tailnet and an external Gateway on public 443, amendment of 2026-12-12](../../name-serving/decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md#amendment-2026-12-12-nonprod-and-prod) serves it.
- **Tokens.** Each cluster's zone token, separate from external-dns's token, is a Sealed Secret named `cloudflare-token`. The controller certificate of that cluster seals it. Argo CD delivers it. No person applies a token by hand, and no plaintext token enters git. This bullet replaces the route of the Decision above, which applied the Secret through stdin.
- **Issuance budget.** Three clusters issue under `corekraft.ca`: kore-vps, kore-nonprod and kore-prod. Let's Encrypt allows 50 new certificates per registered domain per 7 days, and all three clusters draw on that one limit. The figure of 25 new suborgs in the issuance section above counts one cluster only.
- **Order.** The live proof on kore-nonprod covers the flag. Cycle 1 runs on kore-nonprod with the staging issuer. Cycle 2 runs on kore-nonprod with the production issuer. Prod follows by merge, and prod uses only the production issuer.

## Refinement, 2026-12-17: one certificate per environment for public names

[One ACME certificate for each environment, with the solver chosen for each name](../../name-serving/decisions/0301-one-acme-certificate-for-each-environment-with-the-solver-chosen-for-each-name.md) refines this decision for the public names of kore-nonprod and kore-prod. Those names share one Certificate for each environment, and it uses the production issuer only. The budget for each environment is one order and at most two retries in 7 days. The `acme-production` switch in the Decision never entered the flag catalog. The environment's values file names its issuer instead. The internal names keep the certificates this decision gives them. This refinement does not count [Record the public name decisions for nonprod and prod](https://github.com/corekraft/kore/issues/5162), the amendment of 2026-12-12, which is still proposed. The refinement applies once that decision is accepted.
