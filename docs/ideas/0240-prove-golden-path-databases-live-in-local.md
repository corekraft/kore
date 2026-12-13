---
summary: A live local run with golden-path-databases on, the proof for turning the flag on in the local overlay
hypothesis: With golden-path-databases on, kore local up converges and the PostgreSQL claim of Undercurrent reads Ready and DatabaseHealthy.
expected-outcome: The claim reads Synced, Ready and DatabaseHealthy on a volume that stays the same across runs.
measurement: Read the claim conditions and the CloudNativePG cluster state at the end of kore local up on kore-local.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5367
outcome: confirmed
---

# Idea 0240: Prove golden-path-databases live in local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: golden-path-databases
- Environment: local
- Build: 233baa6d0ad69bc197b20676f8fc74215549ea35
- Wiring: golden-path-databases on; features sha256:28338cd0bb25164c1d3c646f943fe4d5747425d6351f7641788975a0dfe11396
- Path: infra/charts/golden-path-workload/templates/workload.yaml, tools/kore/src/platform/golden-path-delivery-database-claims.ts, infra/apis/postgresql/compositions/local.yaml
- Evidence: https://github.com/corekraft/kore/issues/5130#issuecomment-7660848857
- Recorded: 2026-12-13

Run 4 of the local run, on commit db567afb with golden-path-databases on, ended with the PostgreSQL claim Ready and DatabaseHealthy, on the same volume as run 2. The BFF pod was re-created with the database settings and ran 1 of 1.

## Run facts

- Run 4 proves the flag. It ran on commit db567afb2551fff0110714c422aeb484d785cddc of the branch proof/golden-path-databases-local, where the flag is on in the local overlay. The Build field of this record, 233baa6d0ad69bc197b20676f8fc74215549ea35, names the checkout where the recorder wrote the outcome. That checkout has db567afb as its base.
- Run 3 found that turning the flag off leaves the Argo CD Application of the database OutOfSync. This is a known finding, not a blocker.
- The runs ran on the local cluster kore-local, on the host of the data lead. Evidence: [live proof: five flags in one fresh local run, for release-gate clearance toward nonprod and prod](https://github.com/corekraft/kore/issues/5130#issuecomment-7660848857), a comment by the run writer.
