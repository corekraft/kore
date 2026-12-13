---
summary: Attempt 6 on kore-nonprod ran with acme-dns01 on and passed
hypothesis: With acme-dns01 on, the certificates of kore-nonprod are Ready and verify on the public hosts.
expected-outcome: All certificates are Ready and the public hosts verify.
measurement: Read the run record of attempt 6 on kore-nonprod, head 437a1cb2, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5593
outcome: confirmed
---

# Idea 0304: Prove acme-dns01 on kore-nonprod with attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: acme-dns01
- Environment: nonprod
- Build: 9afdbd4f1ffd2b73afaa9aa6c1330c8cf7b60cf6
- Wiring: acme-dns01 on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: infra/charts/platform-certificate/templates/acme-dns01.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5 (both passes exit 0): 13 certificates all Ready and certificate verified on both public hosts. Gap: the issuer name, the Order list and the DNS-01 challenge were not read. Limit: a person login that lands in the app, the app database and the real Undercurrent images are not proven. Screenshots in the comment: sign-in page and template front page.
