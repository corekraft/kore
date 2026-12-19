---
status: accepted
summary: Each environment holds one ACME certificate for its public names, and cert-manager chooses the solver for each name.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0301: One ACME certificate for each environment, with the solver chosen for each name

Source: [`infra/plans/23-undercurrent-on-corekraft.md` § The public name](../../../../infra/plans/23-undercurrent-on-corekraft.md#the-public-name)

Refines: [The platform owns the Gateway, its listeners and its certificate; charts own routes only](0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md), [A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](../../names-certificates/decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md), [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](../../names-certificates/decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md)

## Context

Each environment holds many certificates today. It holds per-suborg wildcards, one HTTP-01 certificate for each foreign name, and one certificate for each listener. Each new suborg adds two orders against the shared domain limit.

Owner-main chose to end TLS once for each environment, with one multi-name certificate. The choice is in [Decision: Reversible route: partly. A render check behind an off flag is reversible. Ordering and the supersede stay one-way. Should each environment end TLS once, with one multi-name certificate?](https://github.com/corekraft/kore/issues/6430).

This record answers [Decide whether each environment ends TLS once with one multi-name certificate](https://github.com/corekraft/kore/issues/6311). It is part of [Issue each wildcard certificate once, store it encrypted and restore it after a wipe on nonprod and prod](https://github.com/corekraft/kore/issues/5662).

## Decision

owner-main decided it under the delegation of the owner on 2026-12-17.

### Scope

- This decision covers the public ACME names of kore-nonprod and kore-prod.
- kore-vps stays as it is.
- "One certificate" means one Certificate object. It has one key and one Secret. Its names cover every public name of its environment.
- "One certificate" does not mean one certificate for the whole platform. It does not mean one certificate for both environments.
- Each certificate has one issuer. This is the rule: one certificate, one issuer.
- The names from the in-cluster CA stay in their own certificate. These are the names of kore-platform-wildcard and of Keycloak. Their issuer is the in-cluster CA.
- The public ACME names of an environment take that environment's production issuer.
- The internal names keep their certificates. This decision does not change them.

### Answers to the open questions

- **Internal names.** Internal names stay out of the public certificate. They keep their current certificates. They have a different exposure. Where the in-cluster CA signs them, they have a different issuer.
- **kore-platform-wildcard.** kore-platform-wildcard stays in its own in-cluster CA certificate. The rule is one certificate, one issuer.
- **Shared domain limit.** Add no new mechanism across clusters.

  The caps of each environment hold nonprod and prod at no more than 6 orders in 7 days. This ADR does not change kore-vps. So the total stays far below 50.

  Before any order, the operator reads the recent issuance for the registered domain in the CT logs, for example crt.sh, read only. The operator records the count in the ticket of the order. If the count is 25 or more, the operator stops and asks owner-main.

### Owner of the Certificate

Name serving owns each Certificate and its release. The [Name serving charter](../CHARTER.md) gives it that role.

The platform owns the certificate of each listener, as [The platform owns the Gateway, its listeners and its certificate; charts own routes only](0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md) says. The merged pull request [docs(name-serving): own the Gateway certificate release, and keep the issuers with Names and certificates](https://github.com/corekraft/kore/pull/6405) divides the work. Names and certificates keeps the issuers, as the [Names and certificates charter](../../names-certificates/CHARTER.md) says.

### The solver for each name

cert-manager chooses the solver for each name in a Certificate. The pinned version is v1.21.3, as [versions.yaml](../../../../infra/catalog/versions.yaml) sets it. These are the rules:

- A wildcard name uses DNS-01 only.
- An exact name in a zone that `dnsZones` lists uses DNS-01. A match on `dnsZones` outranks a match on a label. To force HTTP-01 for such a name, the HTTP-01 solver needs `dnsNames`.
- A foreign name uses HTTP-01 when its Certificate carries the label `platform.kore.dev/acme-challenge: http01`. A foreign name stays outside every `dnsZones` entry.

A check read the cert-manager source file `pkg/util/solverpicker/solverpicker.go` at that version. It also read the ClusterIssuer templates of the platform-certificate chart.

Its findings are in the comment on [Decision: Reversible route: partly. A render check behind an off flag is reversible. Ordering and the supersede stay one-way. Should each environment end TLS once, with one multi-name certificate?](https://github.com/corekraft/kore/issues/6430).

No live order has tested these rules. The code that copies labels onto an Order is not verified. The first step of the chain checks the labels with a dry run and no order.

### Orders

- The budget for each environment is one order and at most two retries in 7 days.
- An environment never makes more than 3 orders for an identical set of names in 7 days. [Let's Encrypt rate limits](https://letsencrypt.org/docs/rate-limits/) allows 5 for one identical set in 7 days. This cap stays below that limit.
- When an order is Ready, capture its Secret before any other change. The captured Secret goes into the existing off-box backup. It is age-encrypted only to the owner's recovery recipient. The owner keeps its identity off the box and off the controller. The vps sops recipient is not a recipient of this copy. This wording is the correction of owner-main, under the delegation of the owner on 2026-12-17 in [Decision: Which store and restore path keep the wildcard certificates through a wipe, with no new order?](https://github.com/corekraft/kore/issues/6264#issuecomment-7823530770). It has its own prefix for each environment in the existing backup bucket. No file goes into git, not even sealed.
- A restore is a step in the existing restore path, and it needs the owner's recovery identity, as any restore after a wipe does. If the owner is absent or the copy is missing, the fallback is a new order. That order stays within the budget of this decision. Before that order, its ticket records the count of the CT logs.
- The exception ends when the secrets API is live on prod. Then the key moves into the store, and the backup copy becomes a normal backup of that store.
- The restore drill for the new prefix proves the restore with a canary certificate on nonprod. It never uses the prod key. The proof is in the ticket [Prove the issue-once restore: a wipe of an empty kore-nonprod with zero new orders, then kore-prod](https://github.com/corekraft/kore/issues/6310). Nobody uses the prefix before that proof ends.
- The capture writes only the encrypted object. It never prints the key, never logs it and never keeps it on local disk beyond the pipe. A test must prove that the uploaded object does not decrypt without the recipient.
- owner-main decided the storage under the delegation of the owner on 2026-12-17. The copy is a recorded exception to the secrets-store principle. owner-main approved it, and the owner delegated this on 2026-12-17. The exception is recorded in [The captured certificate Secret is a recorded exception to secrets living only in the store](../../data-protection/decisions/0303-the-captured-certificate-secret-is-a-recorded-exception-to-secrets-living-only-in-the-store.md). Nothing enters git.
- Batch each change to the set of names. Make at most one such change a day.
- A change to the set of names spends the one order of the environment's 7-day window. It does not spend a retry.

### Nonprod goes first, with the production issuer

- kore-nonprod goes first, with the production issuer.
- Drop the staging step. Nonprod is always trusted, so every certificate it serves must chain to a public root. A staging certificate chains to no public root. Nonprod therefore never serves one. A staging order adds an order that serves nothing. The production order proves the same solver path.

### Prod follows

- Prod waits for the recorded outcome on kore-nonprod.
- Prod uses only the production issuer.
- No kore platform up or hand converge runs on kore-nonprod or kore-prod without the owner's yes.

### The acme-production switch is removed

- The flag `acme-production` never entered the [flag catalog](../../../../infra/catalog/flags.yaml). This decision removes it from the plan that names it.
- No flag selects the production issuer. The environment's values file names its issuer in `acmeDns01.certificateIssuer`. Nonprod and prod name the production issuer there.

### Failure and renewal

- One failed order blocks every public name of the environment. This decision accepts that risk.
- Renewal starts at two thirds of the certificate's lifetime. For a 90-day certificate, renewal starts on day 60, which leaves about 30 days to fix a failure.
- An alert fires when the Certificate is not Ready for more than 1 hour.

## Consequences

- One key covers every public name of an environment. A key compromise reaches each of those names.
- A change to the set of names reissues the whole certificate. Batch these changes for that reason.
- A new suborg adds its names to the environment's one certificate. That is a change to the set of names, so it follows the batching rule.
- A failed order blocks every name of the environment. A failed renewal leaves the current certificate in service until it expires.
- The budget counts one environment. The shared domain limit counts every cluster on the registered domain. This budget does not cap that shared limit.
- [A name under another domain is served after an HTTP-01 proof, and certificates come from ACME](../../names-certificates/decisions/0157-a-name-under-another-domain-is-served-after-an-http-01-proof-and-certificates-come-from-acme.md), [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](../../names-certificates/decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md) and [The platform owns the Gateway, its listeners and its certificate; charts own routes only](0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md) each carry a refinement note that points here.
