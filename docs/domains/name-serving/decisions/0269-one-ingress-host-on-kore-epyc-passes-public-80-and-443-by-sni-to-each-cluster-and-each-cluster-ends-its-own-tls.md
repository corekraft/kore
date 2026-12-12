---
status: proposed
summary: One host-level ingress on kore-epyc takes the public ports 80 and 443, passes each stream by its SNI to the Gateway node port of the cluster that owns the name, holds no key, and leaves each cluster to end its own TLS with its own wildcard.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0269: One ingress host on kore-epyc passes public 80 and 443 by SNI to each cluster, and each cluster ends its own TLS

Source: [`infra/plans/23-undercurrent-on-corekraft.md` § The Live Point](../../../../infra/plans/23-undercurrent-on-corekraft.md#the-live-point)

## Context

[kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](../../host-node/decisions/0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md). Both clusters serve names under `corekraft.ca`, and public traffic for each must reach that cluster alone.

Two owners of the public ports were possible. The external Gateway of the prod cluster could take them. That choice would make the nonprod path depend on prod, and prod would hold the nonprod names. The owner chose one ingress host on kore-epyc instead, as the decision on [Wayfinder: Undercurrent up on kore-prod and kore-nonprod today](https://github.com/corekraft/kore/issues/5108) records.

Each cluster already gets its own DNS-01 wildcard from its own cert-manager, under the [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](../../names-certificates/decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md). That makes passing TLS through the host possible without a copied key.

## Decision

- **One ingress host.** kore-epyc runs one host-level ingress. It takes the public TCP ports 80 and 443 for every name under `corekraft.ca`. The external Gateway of either cluster does not own these ports.
- **Pass by SNI, never end TLS.** The ingress reads the server name in each TLS hello. It sends the stream unchanged to the Gateway node port of the cluster that owns the name's suffix. It holds no certificate and no key. A name that no record owns still passes to the cluster that owns its suffix, and that cluster's Gateway refuses it. The ingress closes only a connection with no SNI, or with an SNI outside both suffixes.
- **Port 80.** The role's ticket chooses between passing port 80 by its Host header and refusing it.
- **Each cluster ends its own TLS.** Each cluster's cert-manager orders its own wildcard, so each key stays in the cluster that serves the name. A wildcard covers one label, so each cluster has its own wildcard for its platform domain.
- **The names.** The platform domain of nonprod is `nonprod.corekraft.ca` and the platform domain of prod is `corekraft.ca`. The names are:
  - prod: `undercurrent.platform.corekraft.ca`, served by kore-prod;
  - nonprod: `undercurrent.platform.nonprod.corekraft.ca`, served by kore-nonprod.
- **The routing table has two suffix rules.** It has no entry for any one service. The suffix `.nonprod.corekraft.ca` goes to kore-nonprod, and the longest match wins. The suffix `.corekraft.ca` goes to kore-prod. A generator in tools/kore reads the platform domain of each overlay and writes the table.
- **The apex.** The apex `corekraft.ca` goes to kore-prod.
- **Gated by one host variable.** The role is off by default. A later change turns it on, and that change is its own live run.
- **No DNS record changes.** This decision changes no DNS record. It names no public address of any host, because the repository is public.

## Consequences

- When one cluster is down, only its names fail. The other cluster's names keep answering on their own certificate.
- Each cluster's DNS-01 token is a Sealed Secret, sealed by that cluster's controller certificate. No plaintext token enters git.
- Three clusters, kore-vps, kore-nonprod and kore-prod, draw on one Let's Encrypt issuance budget for the registered domain `corekraft.ca`. The [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01, amendment of 2026-12-12](../../names-certificates/decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md#amendment-2026-12-12-nonprod-and-prod) states the budget.
- The Gateway node port of each cluster carries public names only from the ingress host. The [vps has an internal Gateway on the tailnet and an external Gateway on public 443](0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md#amendment-2026-12-12-nonprod-and-prod) names its listener.
