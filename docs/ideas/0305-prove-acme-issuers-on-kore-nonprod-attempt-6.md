---
summary: Attempt 6 on kore-nonprod ran with acme-issuers on and passed
hypothesis: With acme-issuers on, the public certificates of kore-nonprod verify on the public hosts.
expected-outcome: The certificates that the public hosts serve verify.
measurement: Read the run record of attempt 6 on kore-nonprod, head 437a1cb2, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5594
outcome: confirmed
---

# Idea 0305: Prove acme-issuers on kore-nonprod with attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: acme-issuers
- Environment: nonprod
- Build: 0a88bd8741e12848673c1083e2933c4925ba744c
- Wiring: acme-issuers on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: infra/charts/platform-certificate/values.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5 (both passes exit 0): The proof-only commits set the production certificate issuer, and the certificates verify on both public hosts. Gap: the issuer name was not read. Limit: a person login that lands in the app, the app database and the real Undercurrent images are not proven. Screenshots in the comment: sign-in page and template front page.
