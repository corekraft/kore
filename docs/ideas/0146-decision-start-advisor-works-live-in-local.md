---
summary: decision-start-advisor works live in local
hypothesis: With decision-start-advisor on in local, the decision schedule on kore-agents starts the challengers and the advisor for a released brief, and closes the brief after the decision.
expected-outcome: One released brief goes from no verdict to a recorded advisor decision and a closed issue, with no person or lead.
measurement: A live run of decision schedule on kore-agents with the environment of its service and the flag on in a separate checkout.
safety-pattern: feature-flagged
date: 2026-12-08
parent: #3816
issue: https://github.com/corekraft/kore/issues/3891
outcome: confirmed
---

# Idea 0146: decision-start-advisor works live in local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: decision-start-advisor
- Environment: local
- Build: 53e5155ad853e1a16da51d63d60cc670068a9855
- Wiring: decision-start-advisor off; features sha256:7d1b8ee41103a887af1f96870dc812dba7fcae9ec846a52d3a7536e8758e1db1
- Path: decision schedule, then decision default --start-advisors, on kore-agents
- Evidence: https://github.com/corekraft/kore/issues/3861#issuecomment-7506288114
- Recorded: 2026-12-08

The live run was on kore-agents on 2026-12-08, 04:25 to 04:47 UTC, at commit ee30391ed, with the environment of the service. The flag was on only in a separate checkout, which is now removed. The build and wiring fields of this record name the checkout that wrote the record, where the flag was still off. The schedule started a Sonnet challenger, an Opus challenger and the advisor for one test brief. The advisor recorded its decision, and the schedule closed the brief. No challenger or advisor session stayed open. The decision.scheduled event came after this run, in c7d8a7720. An integration test covers it, and the host build wrote one to a temporary ledger on 2026-12-08.
