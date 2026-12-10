---
summary: host-published-ports proves in vps
hypothesis: With host-published-ports on, the vps host passes TLS on tailnet port 443 to the internal Gateway and drops the internal node port from outside the tailnet
expected-outcome: A tailnet member that is not the host completes a TLS handshake on port 443 and on the node port, the outside check passes, and the Gateway rows of status are ready
measurement: One vps-apply of kore-vps from a pushed commit with the flag on, then openssl s_client from a tailnet member, the outside-check workflow, and kore platform status --environment vps --json
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4340
---

# Idea 0195: host-published-ports proves in vps

## Limits

The live run proves only the internal Gateway row. No Service holds the node ports of the public HTTPS row and of the DNS rows. The network namespace test proves those rows.
