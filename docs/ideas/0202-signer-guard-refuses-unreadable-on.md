---
summary: The signer guard refuses an on: value it cannot read whole, behind workflow-permissions-unreadable-on
hypothesis: With workflow-permissions-unreadable-on on, the signer guard refuses every on: value it cannot read whole, and still passes the real workflows
expected-outcome: The guard on the real .github/workflows exits 0 with the flag on, and refuses each wrapped-list fixture with exit 1
measurement: Run harness hook workflow-permissions --strict with the flag on in a scratch overlay: exit 0 on the real .github/workflows, exit 1 on each wrapped-list fixture
safety-pattern: feature-flagged
date: 2026-12-10
issue: 3232
---

# Idea 0202: The signer guard refuses an on: value it cannot read whole, behind workflow-permissions-unreadable-on
