---
summary: The prod install ran with acme-issuers on
hypothesis: With acme-issuers on, the prod install issues no new certificate order and every certificate is Ready.
expected-outcome: The run orders no new certificate, and no Let's Encrypt order fails or waits.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5670
outcome: confirmed
---

# Idea 0319: Prove acme-issuers on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: acme-issuers
- Environment: prod
- Build: 8d1c542f8155cb3c40dcb3601776abfc395a1ed4
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. All certificates are Ready. The run ordered no new certificate. The five Let's Encrypt orders all come from 2026-12-13, and no order failed and no order waits. A later read of the same install shows the ClusterIssuers letsencrypt-production, letsencrypt-staging, kore-local-ca and kore-local-selfsigned, all Ready. No order uses letsencrypt-staging. The read is in [the prod reads of owner-relay](https://github.com/corekraft/kore/issues/4955#issuecomment-7687304989). Limit: no read shows the issuer name of the served chain.
