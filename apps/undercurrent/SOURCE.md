# Source of this folder

This folder holds the code of the repository corekraft/undercurrent at one pinned commit:

`359addff85e2600ab9e718042532229929c76eeb`

The copy is verbatim, except for these three things:

- Left out, the `.github` folder of the old repository: its workflows, its repository ruleset and its pull request template. No workflow of this folder publishes an image.
- Left out, seven tests that read the old `.github` folder: `tests/app-check-workflow.test.mjs`, `tests/images-workflow.test.mjs`, `tests/package-seed.test.mjs`, `tests/package-visibility.test.mjs`, `tests/repository-files.test.mjs`, `tests/ruleset.test.mjs` and `tests/workflows.test.mjs`.
- Two runtime literals, in `bff/src/test/kotlin/dev/kore/bff/cockpit/RedactionTest.kt` and `bff/src/test/kotlin/dev/kore/bff/cockpit/SnapshotRouteTest.kt`. Each fake token is built at run time from two parts, so no token-shaped text sits in git. The values stay the same.
- Stripped, the comment lines, under the Kore rule that code and config carry no comments. The `frontend/Dockerfile` stays. No Kore build reads it; only the old images workflow did.

The `frontend/package-lock.json` stays. The check script runs `npm ci`, and that reads the lockfile.
