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

Ingress run on kore-epyc. At the flags-only head aa3789d73f269f4ef62e661402aa69cf3f5c8834, check mode failed, because HAProxy is not installed in check mode. At the proof head ceb327e804fecb3ee4ea7a5204c9b77ba206e2e1, the play adds ignore_errors on three HAProxy tasks, and check mode ended with failed=0 changed=3 ignored=3. The real run, 07:06:05Z to 07:07:35Z, ended with ok=68 changed=8 failed=0 ignored=0. HAProxy 3.0.11 listens on the public interface, as the outside reads show, and the real run left it running. Limits: the routing by SNI name to a cluster is not proven, because no external gateway listens behind HAProxy yet. The proof branch proof/epyc-ingress is never merged. The flags are not on in main, so a converge of kore-epyc from main closes ports 80 and 443 again.
