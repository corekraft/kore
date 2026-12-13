---
summary: The ingress run on kore-epyc ran with epyc-public-ports on and applied
hypothesis: With epyc-public-ports on, the firewall of kore-epyc opens TCP 443 on the public interface.
expected-outcome: TCP 443 answers from outside the host.
measurement: Read the ingress run comment on the ticket of the local runs, posted by owner-relay, with the outside reads of 51.222.43.165.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5567
outcome: confirmed
---

# Idea 0296: Prove epyc-public-ports on kore-epyc with the ingress run

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: epyc-public-ports
- Environment: prod
- Build: 59dea73d09d76603bc55d990e1781f9015f57294
- Wiring: epyc-public-ports on; features sha256:c8f5c8c2e7e8afb138d6e91781ccf909ef0c7b49fd4c0a4c55b91f76a1aeeac9
- Path: infra/hosts/vps/epyc.yaml
- Evidence: https://github.com/corekraft/kore/issues/5130#issuecomment-7667953159
- Recorded: 2026-12-13

Ingress run on kore-epyc. At the flags-only head aa3789d73f269f4ef62e661402aa69cf3f5c8834, check mode failed, because HAProxy is not installed in check mode. At the proof head ceb327e804fecb3ee4ea7a5204c9b77ba206e2e1, the play adds ignore_errors on three HAProxy tasks, and check mode ended with failed=0 changed=3 ignored=3. The real run, 07:06:05Z to 07:07:35Z, ended with ok=68 changed=8 failed=0 ignored=0. TCP 443 is open from the Mac and from a second machine, and HAProxy listens on the public interface only. Limits: the routing by SNI name to a cluster is not proven, because no external gateway listens behind HAProxy yet. The proof branch proof/epyc-ingress is never merged. The flags are not on in main, so a converge of kore-epyc from main closes ports 80 and 443 again.
