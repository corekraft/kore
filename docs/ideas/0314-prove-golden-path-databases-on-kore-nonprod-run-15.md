---
summary: Run 15 on kore-nonprod ran with golden-path-databases on
hypothesis: With golden-path-databases on, the app delivery claims its PostgreSQL databases and they become Ready.
expected-outcome: The claims undercurrent-db, keycloak-db and backstage-db are Ready and the migrations succeed.
measurement: Read the run 15 reads of owner-relay on the ticket of the local runs, head bd73bea0.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5646
outcome: confirmed
---

# Idea 0314: Prove golden-path-databases on kore-nonprod with run 15

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: golden-path-databases
- Environment: nonprod
- Build: 71845a4cadfcc58a79ff8831259da3544fe0e8ba
- Wiring: golden-path-databases on; features sha256:7df198c3e98849423c1a751432a397b1e3d4eebbcd6c821e85b4ecbd43642992
- Path: tools/kore/src/platform/golden-path-delivery-database-claims.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7679066025
- Recorded: 2026-12-13

Run 15, head bd73bea085233c077e5c1f2864ac71b15a635325. undercurrent-db, keycloak-db and backstage-db are Ready. Migrations 1 to 3 succeeded. The tables events, spring_session, spring_session_attributes and schema_migrations exist, and the PVC is Bound on kore-retained. Limit: the app writing to the database is not shown (events is 0 before any sign-in) and the pod image of undercurrent-db-1 was not read.
