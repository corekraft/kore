---
summary: host-published-ports proves in vps
hypothesis: With host-published-ports on, the vps host passes TLS on tailnet port 443 to the internal Gateway and drops the internal node port from outside the tailnet
expected-outcome: A tailnet member that is not the host completes a TLS handshake on port 443 and on the node port, the outside check passes, and the Gateway rows of status are ready
measurement: One vps-apply of kore-vps from a pushed commit with the flag on, then openssl s_client from a tailnet member, the outside-check workflow, and kore platform status --environment vps --json
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4340
outcome: confirmed
---

# Idea 0195: host-published-ports proves in vps

## Limits

The live run proves only the internal Gateway row. No Service holds the node ports of the public HTTPS row and of the DNS rows. The network namespace test proves those rows.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: host-published-ports
- Environment: vps
- Build: 2708af079c009ea3550c42fdc12c46cbd09b7f87
- Wiring: host-published-ports on; features sha256:6c64276e3600db57093c8de3cfc0c12f49bfca7b0c39e5a3e05fdaacc15e4061
- Path: host role firewall from the port table, and the internal Gateway NodePort in platform-config
- Evidence: Run of 2026-12-10 from proof commit 2708af079: https://github.com/corekraft/kore/issues/1404#issuecomment-7578325818 ; outside checks https://github.com/corekraft/kore/actions/runs/48491130984 and https://github.com/corekraft/kore/actions/runs/48491170516
- Recorded: 2026-12-10

Confirmed. After vps-apply from the pushed proof commit, vps-check gave changed=0. A tailnet member that is not the host completed a TLS handshake with the in-cluster CA on port 443 and on port 30443. The outside checks on ports 30443 and 443 passed. The kore-gateway-api row of status is ready. Limits: other flags were on in the overlay, so the run does not prove this flag alone. The run proves only the internal Gateway row; it did not test the public redirects (no external Gateway) or the DNS redirect. The run used vps-apply only, not platform up. No run set the flag off after up.
