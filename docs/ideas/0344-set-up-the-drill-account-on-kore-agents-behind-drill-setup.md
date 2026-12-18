---
summary: With drill-setup on in the local overlay, the vps agents role creates the account kore-drill, its root-owned tools, the PostgreSQL 17 packages with no cluster and the identity helper on kore-agents, and nothing else
hypothesis: With drill-setup on in the local overlay, the agents role on kore-agents creates the drill account kore-drill, /var/lib/kore-drill, root-owned tools in /usr/local/libexec/kore-drill, the postgresql-17 packages with no default cluster and the identity helper; with the flag off the role makes none of these changes. database-backups stays off, so agents_weekly_drill_enabled stays false: no timer, no drill run, no secret.
expected-outcome: The ansible-playbook --check --diff output for the kore-drill-identity tag lists only those changes, and after the real run a listing of names and modes of /var/lib/kore-drill and /usr/local/libexec/kore-drill shows the same.
measurement: The owner runs ansible-playbook --check --diff for the kore-drill-identity tag on kore-agents before the real run, then the real run; the outputs and a names-and-modes listing are posted on the ticket.
safety-pattern: feature-flagged
date: 2026-12-18
issue: https://github.com/corekraft/kore/issues/6688
outcome: confirmed
---

# Idea 0344: Set up the drill account on kore-agents behind drill-setup

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: drill-setup
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/6456#issuecomment-7851676687
- Recorded: 2026-12-18

owner-main waived the live run before drill-setup goes on in the local overlay (delegated by the owner 2026-12-17); scope, reason, proof order and way back are in the comment. The proof follows on the ticket: the owner's ansible-playbook --check --diff output for the kore-drill-identity tag before the real run, then the real run recap, then a names-and-modes listing of /var/lib/kore-drill and /usr/local/libexec/kore-drill.
