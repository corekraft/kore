---
summary: Prove judge-expand-proof on local
hypothesis: With judge-expand-proof on in local, `harness judge expand-proof 8188` posts one Expand proof line on the pull request titled feat(platform): the vps host layer refuses without --on-host, whatever the host check returns
expected-outcome: The command posts one Expand proof line on that pull request, and its comment URL serves as the live-run evidence of judge-expand-proof in local
measurement: The line the command prints and the comment URL it posts on that pull request, read against the outcome record on main
safety-pattern: feature-flagged
date: 2026-12-22
issue: https://github.com/corekraft/kore/issues/8211
---

# Idea 0350: Prove judge-expand-proof on local
