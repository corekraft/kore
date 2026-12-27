---
summary: Prove judge-expand-proof on local
hypothesis: With judge-expand-proof on in local, `harness judge expand-proof 8188` posts one Expand proof line on the pull request titled feat(platform): the vps host layer refuses without --on-host, whatever the host check returns
expected-outcome: The command posts one Expand proof line on that pull request, and its comment URL serves as the live-run evidence of judge-expand-proof in local
measurement: The line the command prints and the comment URL it posts on that pull request, read against the outcome record on main
safety-pattern: feature-flagged
date: 2026-12-22
issue: https://github.com/corekraft/kore/issues/8211
outcome: confirmed
---

# Idea 0350: Prove judge-expand-proof on local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: judge-expand-proof
- Environment: local
- Build: 4ee2f1ff5649478ddc8b6821f3790ce42a3a1cbc
- Wiring: judge-expand-proof on; features sha256:9b7467f9292fd177910805b22403bc30d906d1d130e4e959d607c4dc7aa0f18d
- Path: tools/harness/src/cli/judge-expand-proof-command.ts
- Evidence: https://github.com/corekraft/kore/pull/8188#issuecomment-7932233739
- Recorded: 2026-12-22

with the flag on in a local commit of a separate clone, harness judge expand-proof 8188 passed and posted the Expand proof line on 8188
