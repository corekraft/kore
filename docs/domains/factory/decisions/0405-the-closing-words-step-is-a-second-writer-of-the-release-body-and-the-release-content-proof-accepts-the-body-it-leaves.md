---
status: accepted
summary: The closing-words step is a second writer of the release pull request body, and the release content proof accepts the body that the step leaves, with each closing word before a ticket replaced by refs.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0405: The closing-words step is a second writer of the release body, and the release content proof accepts the body it leaves

Source: [fix(release): the release pull request closes no ticket through its change list](https://github.com/corekraft/kore/issues/9044)

Refines: [A release pull request lands through the judge on a release content proof](0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md). Rule 18 of the proof no longer expects the changelog section as it is. It expects the section with each closing word before a ticket replaced by `refs`, and it refuses any other body.

## Context

release-please writes the body of the release pull request at each push to main. GitHub reads the closing words in that body when the pull request merges, and each closing word before a ticket closes that ticket. The merge of release 0.85.0 closed 51 tickets that were open on purpose.

Rule 18 of the release content proof compared the body with the header, the changelog section and the footer. The body that release-please writes is that text. A body that the closing-words step edited was refused, so the judge refused every edited release.

## Decision

1. **The closing-words step is a second writer of the body.** It runs in the release-please job after the release-please action, with `if: always()`. Each write by release-please is followed by a write by the step, in the same job. The step runs as soon as the action returns, so the body is cleaned before the job ends.
2. **Between the two writes, the body holds the closing words.** The window is the time between the action's write and the step's write, inside one run of the job. The judge cannot merge in that window, because rule 18 refuses a body with a closing word. A merge made by hand in that window can still close tickets. The job's concurrency group runs one release-please run at a time, so no second run writes in between.
3. **One function makes the rewrite, and loading it acts on nothing.** It is `withoutClosingWords` in `tools/harness/src/judge/release-closing-words.ts`, a library with no action at import. The mise task `release-closing-words` runs `tools/harness/src/judge/release-closing-words-main.ts`, the only file that reads the release pull requests and edits them. Nothing imports that file. The proof imports the library. A harness bundle that loads the proof runs no step and reads no release body.
4. **The proof expects the rewritten section.** Rule 18 accepts a body equal to the header, the changelog section with each closing word before a ticket replaced by `refs`, and the footer. It refuses a body that keeps a closing word, and it refuses any other edit. The changelog keeps the closing words, because the commits carry them. The notes rule reads the section as the changelog holds it.
5. **A failed step holds up no release.** The dispatch job runs when the release-please job created a release, even if that job failed at the closing-words step, and the release-please job stays red.
6. **Both parts land together.** The step and the proof change must be on main in the same merge. A harness bundle built before this change expects the section as it is, and it refuses every edited release body.

## Exception to one owner per resource

This record is a recorded exception to [One owner per resource](../../../principles/platform/one-owner-per-resource.md).

1. The exception covers one resource only: the body of the open release pull request. The step lists the open pull requests from the release branch, and keeps only those whose labels hold `autorelease: pending`. The label is read from each pull request, not from the search, because the search index can lag. When release-please wrote a release pull request in this run, the step fails unless that pull request is one of those kept.
2. Two writers write that body. Both belong to one owner: the release job of product-factory. They run in one job, one after the other. They never run at the same time.
3. The second writer changes only the closing words before a ticket. Rule 18 of the release content proof refuses any other change. So neither writer can undo the other without notice.
4. Reason: release-please has no setting that removes the closing words from the default notes. The pinned version is release-please 17.6.0, used by the release-please action at commit 45996ed1f6d02564a971a2fa1b5860e934307cf7. These files in that package were read:
   - `schemas/config.json`, lines 97 to 101: `changelog-type` takes `default` or `github`.
   - `build/src/factory.js`, line 120, and `build/src/factories/changelog-notes-factory.js`, line 21: the value `github` selects `build/src/changelog-notes/github.js`.
   - `build/src/changelog-notes/default.js`, line 67: the default notes carry each commit's references, which give `closes [#n]`.
   - `build/src/strategies/go-yoshi.js`, line 158: replaces `closes` with `refs`, only for the go-yoshi strategy. Kore uses `release-type: simple`.
     The value `github` changes all notes. The release content proof refuses them, because it builds the section from commit subjects. A pull request title in those notes can still hold a closing word.
5. The exception ends when release-please can write the body without closing words. A person looks at this exception with each change of the release-please pin. The latest look is due 2027-03-31. Decided by owner-main, 2026-12-24.

## Consequences

- The GitHub release notes of a release say `refs` where release-please wrote `closes`. The ticket links stay.
- A harness bundle from before this change refuses an edited release body. The bundle is a build output, so the fix is to rebuild it from main after the merge.
- The window in decision 2 is as long as the release-please job takes after its action. A manual merge in that window can still close tickets. Nothing in the repository stops it.
- Before a merge by hand, a person reads the body of that moment and sees no closing word.
