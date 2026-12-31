---
status: accepted
summary: The new refusals of the process-kill guard start in audit rule process-kill-target, and main's process-kill refusals stay in enforce.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0489: The process-kill target rule starts in audit

Source: [Guard refuses a signal to the systemd user service, an ancestor or a parent read in the same command](https://github.com/corekraft/kore/issues/9864)

Refines: [The process-kill guard rule starts in enforce](0364-the-process-kill-guard-rule-starts-in-enforce.md)

## Context

The process-kill guard adds new refusals. It judges a kill of pid 0, pid 1, systemd or an ancestor of the session. It judges a kill whose target a parent read gives. It judges a `systemctl` stop, kill, restart, try-restart or isolate of a session unit and `systemctl --user exit`. It judges `loginctl terminate-*`, `loginctl kill-user` and `loginctl kill-session`.

[Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) starts a changed guardrail in audit. [The process-kill guard rule starts in enforce](0364-the-process-kill-guard-rule-starts-in-enforce.md) starts the rule process-kill in enforce. That record covers the rule process-kill only.

## Decision

The new refusals belong to the rule process-kill-target. The rule starts in audit. [The process-kill guard rule starts in enforce](0364-the-process-kill-guard-rule-starts-in-enforce.md) does not cover this rule. `kill 0` moves from allowed to judged in audit.

The rule process-kill keeps each refusal that main has, with the same text and the same tests, in enforce.

The guard fails closed when it cannot read /proc. A read error other than ENOENT or ESRCH gives the finding with the read error; in audit a warning, in enforce a refusal. The guard reads a unit name with or without the .service suffix as one unit.

The replay is the commands of the 14 days before the read, from the local transcripts. It ends with the read on 2027-01-03 18:00Z.

The proof reports three counts: commands read, findings and false refusals. False refusals must be 0. Repair each false refusal and replay it first. Owner-main reads the false refusals at 2027-01-03 18:00Z. Owner-main approves the move to enforce by its own pull request.

The refusal text names the rule. No setting, flag or environment variable bypasses the rule. Host guards that live outside this repository stay as they are.

## Consequences

- While the rule is in audit, each new refusal is a warning and the command runs.
- A wrong refusal is a warning only. Repair each false refusal and replay it first. Owner-main reads the false refusals at 2027-01-03 18:00Z.
- The proof reports commands read, findings and false refusals, and false refusals must be 0.
- After the replay shows 0 false refusals, owner-main approves the move to enforce by its own pull request.
