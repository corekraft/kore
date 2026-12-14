---
summary: The prod install ran with golden-path-databases on
hypothesis: With golden-path-databases on, the app delivery claims its PostgreSQL databases and they become Ready.
expected-outcome: The PostgreSQL clusters of backstage, keycloak and undercurrent are Ready.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5677
outcome: confirmed
---

# Idea 0326: Prove golden-path-databases on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: golden-path-databases
- Environment: prod
- Build: 73cf4bb759bc072abcc52b177b6a5594fafd79c8
- Wiring: golden-path-databases on; features sha256:54233f52aa79e89e40ca5e7a708c3f8829b86f35f9750953161cea681216fdf1
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. Three PostgreSQL clusters are Ready: backstage, keycloak and undercurrent. Limit: database-backups is off, so prod has no backups.
