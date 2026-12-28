---
summary: A local start skips the secrets file that this machine cannot read
hypothesis: With local-up-skip-without-identity on, kore local up on a machine whose key no local secrets file names skips that file and ends well
expected-outcome: kore local up on kore-local ends with exit code 0, one skip line and no decrypt
measurement: One run of kore local up on kore-local
safety-pattern: feature-flagged
date: 2026-12-28
issue: https://github.com/corekraft/kore/issues/9676
outcome: confirmed
---

# Idea 0363: A local start skips the secrets file that this machine cannot read

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: local-up-skip-without-identity
- Environment: local
- Build: a7afc8cabdef1e98a6a85ecfd77625433c1fb9f6
- Wiring: local-up-skip-without-identity on; features sha256:986ce2388d5eeb125acf4b7d1f565b32fc85df5ad8fcfe9a49274ce784c4bece
- Path: tools/kore/src/security/secrets.ts
- Evidence: one run of kore local up on kore-local on 2026-12-28, 18:58Z to 19:06Z, at commit a7afc8cabdef1e98a6a85ecfd77625433c1fb9f6
- Recorded: 2026-12-28

With the flag on, the start skipped the one local secrets document with the line that no age identity matches, decrypted none and ended with exit code 0. All 10 Argo CD applications were Synced and Healthy.
