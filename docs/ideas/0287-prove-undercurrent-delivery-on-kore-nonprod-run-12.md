---
summary: Run 12 on kore-nonprod ran with undercurrent-delivery on and passed
hypothesis: With undercurrent-delivery on, Argo CD delivers the Undercurrent record on kore-nonprod.
expected-outcome: The bff and frontend pods of Undercurrent are Ready in undercurrent--nonprod.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5555
outcome: confirmed
---

# Idea 0287: Prove undercurrent-delivery on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: undercurrent-delivery
- Environment: nonprod
- Build: a1fe785df24ba856b55823d45e1aafed5220720b
- Wiring: undercurrent-delivery on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/platform/golden-path-delivery-undercurrent.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: bff and frontend pods 1/1, the HTTPRoute Accepted. Template images only: the signed Undercurrent images are not proven here. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
