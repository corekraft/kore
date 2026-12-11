---
summary: cert-manager on kore-vps issues the platform wildcard certificates by DNS-01, from Let's Encrypt staging and then production
hypothesis: With acme-dns01 on and the Cloudflare token Secret applied, kore platform up on kore-vps gives Ready wildcard certificates of the organization platform from staging, and then from production when the issuer changes.
expected-outcome: Both platform up runs exit 0, the staging wildcards are Ready before a production request exists, the production wildcards are Ready, and a pod lookup under the zone still returns the gateway Service.
measurement: On kore-vps, read the Certificate, CertificateRequest and Challenge objects, count the challenge TXT records at the authoritative name server of example.com, look up a name under each wildcard from a pod, and query the CAA record and the authenticated-data flag of example.com.
safety-pattern: feature-flagged
date: 2026-12-11
issue: https://github.com/corekraft/kore/issues/4830
outcome: confirmed
---

# Idea 0216: Prove acme-dns01 on kore-vps

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: acme-dns01
- Environment: vps
- Build: 57e8916e62b93a9e8666059868ea44b1d1f484c5
- Wiring: acme-dns01 off; features sha256:f3731c87194418b8dafcadcd4f47c9ff4354bf244fa0ce608f93ca0e11adcd85
- Path: infra/charts/platform-certificate
- Evidence: Live run of 2026-12-11 from commit fc6386c9e with the v0.66.0 locks: https://github.com/corekraft/kore/issues/1404#issuecomment-7627954576
- Recorded: 2026-12-11

Confirmed, 5 of 5 checks of the live request. The run used commit fc6386c9e322e2d7541eafcd166b40e9a6895f6f of main and the v0.66.0 locks, with an uncommitted copy of the vps overlay that turns on acme-dns01 only and then sets the issuer letsencrypt-production. Both platform up runs exited 0. The staging wildcards of platform.example.com and platform.internal.example.com were Ready, with the challenge TXT record written and removed. Production requests were created after staging was Ready, and both production wildcards were Ready. A pod lookup under each wildcard returned the gateway Service; it ran after the production issue. CAA names Let's Encrypt, and a validating resolver sets the authenticated-data flag. The record holds no real domain, address or token. Flag activation was not run.
