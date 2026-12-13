---
summary: The ingress run on kore-epyc ran with epyc-ingress-proxy on and applied
hypothesis: With epyc-ingress-proxy on, HAProxy runs on kore-epyc and listens on the public interface.
expected-outcome: HAProxy 3.0.11 is active and listens on port 443 on the public interface.
measurement: Read the ingress run comment on the ticket of the local runs, posted by owner-relay, with the outside reads of 51.222.43.165.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5568
outcome: confirmed
---

# Idea 0297: Prove epyc-ingress-proxy on kore-epyc with the ingress run

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: epyc-ingress-proxy
- Environment: prod
- Build: 49fd0377237930f60e5d282d64a2feb400b250e3
- Wiring: epyc-ingress-proxy on; features sha256:c8f5c8c2e7e8afb138d6e91781ccf909ef0c7b49fd4c0a4c55b91f76a1aeeac9
- Path: infra/hosts/vps/roles/epyc-ingress/README.md
- Evidence: https://github.com/corekraft/kore/issues/5130#issuecomment-7667953159
- Recorded: 2026-12-13

Ingress run on kore-epyc, proof head ceb327e804fecb3ee4ea7a5204c9b77ba206e2e1: check mode exit 0 (failed=0), real run 07:06:05Z to 07:07:35Z ok=68 changed=8 failed=0. HAProxy 3.0.11 listens on the public interface, and the real run left it running. Limits: the routing by SNI name to a cluster is not proven, because no external gateway listens behind HAProxy yet.
