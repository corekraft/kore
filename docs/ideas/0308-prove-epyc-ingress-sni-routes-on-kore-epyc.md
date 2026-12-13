---
summary: Outside reads of the SNI routing on kore-epyc, with epyc-ingress-sni-routes on
hypothesis: With epyc-ingress-sni-routes on, HAProxy on kore-epyc routes a name in the nonprod suffix to the nonprod gateway by its SNI name.
expected-outcome: Both nonprod names resolve to 51.222.43.165 and answer with a verified certificate, and an unknown name closes with no certificate.
measurement: Read the outside reads that owner-relay posted at 09:31:36Z on the ticket of the local runs.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5610
outcome: confirmed
---

# Idea 0308: Prove epyc-ingress-sni-routes on kore-epyc with outside reads

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: epyc-ingress-sni-routes
- Environment: prod
- Build: 4c2e9376784c824371ea3ff8d8ec43de78e98271
- Wiring: epyc-ingress-sni-routes on; features sha256:c8f5c8c2e7e8afb138d6e91781ccf909ef0c7b49fd4c0a4c55b91f76a1aeeac9
- Path: infra/hosts/vps/roles/epyc-ingress/README.md
- Evidence: https://github.com/corekraft/kore/issues/5130#issuecomment-7669801115
- Recorded: 2026-12-13

Outside reads at 2026-12-13T09:31:36Z: dig of undercurrent.platform.nonprod.corekraft.ca and keycloak.platform.nonprod.corekraft.ca both give 51.222.43.165. openssl s_client with each name as SNI shows the certificate for *.platform.nonprod.corekraft.ca from Let's Encrypt, verify return code 0. An unknown name (other.example.com) closes before any certificate is sent. The host HAProxy sends the suffix .platform.nonprod.corekraft.ca to 10.81.0.10:30444, per the comment. Limits: reads from one outside host; the ports 80 and 443 outside read is in the [ingress run comment on the ticket of the local runs](https://github.com/corekraft/kore/issues/5130#issuecomment-7667953159); a user login is not proven.
