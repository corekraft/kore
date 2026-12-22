---
summary: Prove platform-vps-remote-refusal on vps
hypothesis: With platform-vps-remote-refusal on in vps, kore platform up --environment vps without --on-host exits 1 and refuses the remote run, as the pull request feat(platform): the vps host layer refuses without --on-host, whatever the host check returns describes
expected-outcome: kore platform up --environment vps exits with code 1 and prints the remote refusal
measurement: The exit code and the printed refusal of one live kore platform up --environment vps run on a proof overlay with the flag on in the working tree only, read against the outcome record on main
safety-pattern: feature-flagged
date: 2026-12-22
issue: https://github.com/corekraft/kore/issues/8210
---

# Idea 0349: Prove platform-vps-remote-refusal on vps
