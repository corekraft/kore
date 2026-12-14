---
status: accepted
summary: Refines "Writer panes act as the owner and the judge is an App". The kore-judge App token is minted with contents:write as well as pull_requests:write, so `harness judge merge` run from a judge pane can land the PR it approved. The squash commit stays authored by the PR author, the owner.
date: 2026-12-01
last-verified: 2026-12-01
---

# ADR 0205: The judge token gets contents write so the judge lands what it approves

Source: corekraft/kore#2771, decision brief corekraft/kore#3004

Refines: [Writer panes act as the owner and the judge is an App](0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md)

## Context

[Writer panes act as the owner and the judge is an App](0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md) gives the judge pane a `kore-judge` App token with
pull_requests:write, contents:read and metadata:read. GitHub's
`mergePullRequest` writes the squash commit to `main`, so it needs
contents:write. Every `harness judge merge` from a judge pane therefore failed
with "Resource not accessible by integration (mergePullRequest)" (#2771).
The lead or the main session ran the merge under the owner's login instead, and
`docs/agents/lanes.md` told each judge not to merge. That is a second actor on
every landing and a step that failed on every pull request.

[Read-only roles are bounded by their role definitions, not the role-read-only guard](0202-read-only-roles-are-bounded-by-their-role-definitions-not-the-role-read-only-guard.md) notes that whether an App with contents:read can merge was never
verified. It cannot.

The researcher's brief (#3004) listed four options; both challengers called the
grant a one-way door with no default. The owner chose it on 2026-12-01: add the
permission and prove it on one pull request.

## Decision

- The judge's grant in `tools/harness/src/session/role-token.ts` asks for
  pull_requests:write, contents:write and metadata:read on `kore`.
- The `kore-judge` App's installation must grant Contents: Read and write. A
  token cannot ask for more than the installation holds. If it does not, the
  mint at spawn fails with GitHub's "permissions requested are not granted"
  error, and the owner grants it in the App's settings.
- The judge runs `judge approve` and then `judge merge` itself. The lead's
  manual merge step is no longer needed once the first merge by the App is
  proven.
- The writer, reviewer, orchestrator and advisor identities are unchanged.

## Consequences

- The squash commit on `main` is still authored by the PR's author, the owner
  under `owner-writer` ([Writer panes act as the owner and the judge is an App](0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md)), so the contribution still counts for the
  owner. The merge is shown as made by `kore-judge[bot]`.
- The judge token can now write repository contents. The judge's own definition
  (`.claude/agents/judge.md`) and its guards keep it from editing files or
  pushing, and the `main` ruleset still requires a pull request. The `main`
  ruleset lists the four kore Apps as bypass actors in mode `always`. Narrowing
  that to `pull_request` would stop any App token pushing to `main` directly.
  That is the owner's setting and is not changed here.
- Proof: the first pull request merged by a judge pane, with the owner as the
  squash commit's author, is recorded on #2771. Until then, the lead's manual
  merge stays as the fallback.
