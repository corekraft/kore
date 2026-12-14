---
status: accepted
summary: The platform domain is one Cloudflare zone imported into a person-applied OpenTofu stack with no backend and no token creation; OpenTofu owns DNSSEC and the fixed records (apex, CAA, an anti-spoofing mail set), external-dns owns route records by a TXT ownership record, every record is IPv4 with a 300-second TTL, the owner makes the tokens by hand, "Bring organization domains by delegation, with one platform default zone each"'s delegation model is retired for vps, and any other domain is a foreign domain Kore never writes.
date: 2026-11-30
last-verified: 2026-11-30
---

# ADR 0163: One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records

Source: [#1483](https://github.com/corekraft/kore/issues/1483), decisions 9 and 10 of the owner interview record [#1478](https://github.com/corekraft/kore/issues/1478), and the answerer's reasoning on #1483 (2026-11-20)

Refines: [Bring organization domains by delegation, with one platform default zone each](0042-organization-domains-by-delegation.md) (delegated zones are retired for vps), [The VPS host is converged by an Ansible playbook in the repository](../../host-node/decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md) (OpenTofu owns account-level state: this adds DNS beside the tailnet stack)

## Status

Accepted on 2026-11-30 by the owner on [issue #2633](https://github.com/corekraft/kore/issues/2633), as written. Proposed 2026-11-20.

## Context

Record 10 says DNS is Cloudflare, registrar and DNS, proxy off, a zone-scoped
DNS-edit token in sops, OpenTofu owning the zone, apex, CAA and mail records, and
external-dns owning app records through a TXT registry with a domain filter. The
owner has not bought the domain, so this decision builds what can be proven
before it exists.

[Bring organization domains by delegation, with one platform default zone each](0042-organization-domains-by-delegation.md) assumed an organization delegates a zone to the platform's DNS with NS
records, the `Organization` API checks the delegation through a Crossplane
function, a lapsed delegation has a seven-day grace period, and a host outside a
delegated zone is unsupported. Record 9 instead serves a foreign domain after an
ACME challenge proves its DNS points here, and record 10 keeps every record in
one zone.

The tailnet stack under `infra/tofu/stacks/tailnet` is the precedent for an
account-level OpenTofu stack: applied by a person, no backend, local gitignored
state, credentials from the environment.

## Decision

- **One zone.** The platform domain is one Cloudflare zone. Every other domain,
  including one the owner holds, is a foreign domain: Kore serves it once an
  ACME proof shows its DNS points here, never writes its DNS and holds no
  credential for it.
- **Delegation is retired for vps.** A suborg's default zone is
  `<suborg>.<domain>` inside the one zone: no NS delegation, no delegation check,
  no lapsed-delegation grace. The `Organization` zone field stays. [Bring organization domains by delegation, with one platform default zone each](0042-organization-domains-by-delegation.md) gets
  a pointer to this decision.
- **A new stack, `infra/tofu/stacks/cloudflare`.** Applied by a person from
  their own machine, never by CI or an agent; CI runs only the offline
  `validate-tofu`. It declares no backend: the state is local, gitignored and holds
  only public facts (zone id, records). The provider version is pinned exactly.
  The domain, the account id and the public address are variables with no
  default, fed from run-time values.
- **The zone is imported, not created.** Registration happens in the Cloudflare
  dashboard and creates the zone, so the stack imports it, with `prevent_destroy`.
  Losing the state is recovered by `tofu import` from a documented list, never by
  data loss; no state backup is kept, because the zone is the source of truth for
  the records.
- **Fixed records, owned by OpenTofu.** DNSSEC for the zone, the apex, CAA and the mail records.
  Until the owner picks a mail provider the mail set is anti-spoofing only: a
  null MX (`0 .`), SPF `v=spf1 -all` and DMARC `p=reject`. A real provider later
  replaces it by a change to this stack. CAA issue and issuewild name one CA,
  Let's Encrypt, and gain the account binding after the first ACME account
  exists. Fixed records may exist before public 443 opens, because they serve
  nothing.
- **Route records, owned by external-dns.** Records for routes, each with an
  ownership TXT record. external-dns never edits a record that has no ownership
  record, so a fixed record is safe by construction. An app can never claim the
  apex or a reserved name; admission enforces that (concept 4).
- **Every record is IPv4 with a 300-second TTL.** No AAAA record exists anywhere
  until a separate change proves the Gateway and the firewall answer over IPv6;
  the host roles carry no public IPv6 handling today. A 300-second TTL, in both
  owners' records, makes an address change live in five minutes. Proxy stays off
  (record 10).
- **The owner makes the tokens by hand.** From a scope list in the runbook
  (Zone Read and DNS Edit, one zone), in the Cloudflare dashboard. OpenTofu never
  creates tokens: a `cloudflare_api_token` resource would put token values in the
  local state, and its bootstrap token would be more powerful than any it makes.
  The OpenTofu token stays on the owner's machine, read from the environment at
  run time, never a file or the cluster. The in-cluster token values go to sops
  and reach the cluster through stdin. Each token has a Cloudflare-side expiry of
  12 months, with no scheduled rotation; rotation is replacing the sops document,
  re-applying it and letting the consumer pod roll. An owner-steps wizard for this
  is a follow-up.
- **Domain lifecycle is an infrastructure event.** An expired registration takes
  every app down. The runbook records an owner checklist (registrar lock,
  auto-renew, two-factor on the Cloudflare account) and an expiry alert is a work
  item: notify-only, read from RDAP on kore-agents once proven (unverified).
- **Public suffix.** [Bring organization domains by delegation, with one platform default zone each](0042-organization-domains-by-delegation.md)'s clause to submit the platform domain to the Public
  Suffix List before outside tenants are admitted stays and is not a v1 task: v1
  hosts the owner's own apps, so cookie isolation between suborg subdomains is not
  a v1 property.

## Consequences

- [The VPS host is converged by an Ansible playbook in the repository](../../host-node/decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)'s "OpenTofu owns account-level state (later DNS and a tunnel)" is now
  met by two stacks, tailnet and cloudflare.
- Foreign domains cost the owner a DNS record at their own provider; the platform
  never repairs one.
- Two token Secrets in two namespaces (see the external-dns and ACME decisions)
  mean a revoked token fails one consumer, not both.
- The first live order on vps is: buy, import and apply, owner-made tokens to sops,
  ACME staging proof, production issuer, then external-dns after the external
  Gateway flag.

## Decided by the owner

On 2026-11-20 the owner accepted every recommendation:

- The owner buys the domain at a Cloudflare-supported registrar and tells the
  main session only that it exists; the name never appears on GitHub. The
  Cloudflare-specific proofs wait for it.
- Let's Encrypt, staging first, is the CA named in CAA and in the issuers.
- Suborg names may appear publicly; no internal address or service name reaches
  public DNS.
- Two zone-scoped tokens, one for external-dns and one for cert-manager.
- The tokens are plain Secrets outside the OpenBao-backed `platform-secrets`
  store, applied through stdin, so DNS and certificates never wait on an unseal.
- DNSSEC is on for the zone, owned by OpenTofu.
- A full foreign hostname may appear in a public app record.
- Hardware-key two-factor on the Cloudflare account is an owner action.
- No cookie isolation between suborg subdomains in v1: no Public Suffix List
  entry until outside tenants.
- The mail provider is decided later; the anti-spoofing set stands until then.
