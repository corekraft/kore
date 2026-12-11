---
summary: cert-manager on kore-vps issues the platform wildcard certificates by DNS-01, from Let's Encrypt staging and then production
hypothesis: With acme-dns01 on and the Cloudflare token Secret applied, kore platform up on kore-vps gives Ready wildcard certificates of the organization platform from staging, and then from production when the issuer changes.
expected-outcome: Both platform up runs exit 0, the staging wildcards are Ready before a production request exists, the production wildcards are Ready, and a pod lookup under the zone still returns the gateway Service.
measurement: On kore-vps, read the Certificate, CertificateRequest and Challenge objects, count the challenge TXT records at the authoritative name server of example.com, look up a name under each wildcard from a pod, and query the CAA record and the authenticated-data flag of example.com.
safety-pattern: feature-flagged
date: 2026-12-11
issue: https://github.com/corekraft/kore/issues/4830
---

# Idea 0216: Prove acme-dns01 on kore-vps
