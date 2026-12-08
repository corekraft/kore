---
status: accepted
summary: Behind the judge-release-proof flag, a passing release content proof is evidence for no-behaviour-change, and judge merge holds the pending label off a release pull request until the proof passes again on the merged one.
date: 2026-12-08
last-verified: 2026-12-08
---

# ADR 0235: A release pull request lands through the judge on a release content proof

Source: [Undercurrent Plan](../../../../infra/plans/21-undercurrent.md). The task is [feat(harness): land a release pull request through the judge gates](https://github.com/corekraft/kore/issues/3837). The advisor decided it on [the tracking issue](https://github.com/corekraft/kore/issues/3481): [the release landing ruling](https://github.com/corekraft/kore/issues/3481#issuecomment-7511493845), [the ruling on the label step](https://github.com/corekraft/kore/issues/3481#issuecomment-7512332594) and [the ruling on rule 2](https://github.com/corekraft/kore/issues/3481#issuecomment-7514416081).

## Context

A release pull request is one whose head is the branch `release-please--branches--main` in `corekraft/kore`. No gate admits it. It has no required checks and no safety pattern, and the precheck reads the release manifest as behaviour.

release-please tags a merged release pull request only when that pull request has the label `autorelease: pending`.

## Decision

All of this is behind the flag `judge-release-proof` in the local overlay. The footer that release-please writes is the one part that the flag does not control.

1. **The release content proof is a new kind of evidence for `no-behaviour-change`.** It is not an identity check. It proves the origin of the head commit and the two changed files. It also proves the release base, the version, the notes, the title and the body. It admits one class of pull request that no gate admits now. `harness judge release-proof` runs it.
2. **The precheck uses the proof.** For a release pull request that declares `no-behaviour-change`, a passing proof marks both files as proven. A failing proof refuses the pull request, whatever pattern it declares. The report names this evidence `release content proof`.
3. **`judge merge` holds the label off while it merges.** It refuses unless the proof passes and `check`, `scan` and `integration` succeeded on the head. It also refuses while a release run is active, or if the label is off. It then removes the label, merges the pinned head, and runs the proof again on the merged pull request. It puts the label back only if that proof passes. A failed merge call that left the pull request unmerged also puts the label back.
4. **`queue merge` never updates the branch of a release pull request.** An update adds a commit that the proof refuses.
5. **release-please writes the declaration.** The footer in `release-please-config.json` is the default footer, a blank line and `Safety pattern: no-behaviour-change`. Nobody types that line.

## Consequences

### Cases that stop a release

- A body is over 65,536 characters.
- A commit body holds a second conventional message.
- A pull request body holds a commit override.

### Risks that remain

- The label hold stops the tag. It does not stop a second release pull request. release-please does not see a merged release pull request that has no `autorelease: pending` label. A release run then opens a second one, with a wrong version and old changelog lines. A crash, a failed label write, a failed second proof, or a release run while the label is off can cause this.
- No step closes that window. The time that `integration` takes before the release-please job is the only margin when all steps run.
- A person with write access can edit the title or body after the second proof and before the release job. That person can also edit a release or move a tag.
- A workflow in this repository that writes with `GITHUB_TOKEN` can make a commit that passes rule 2. The content rules still apply to it.

### Recovery when the label is off an open release pull request

Add the label: `gh pr edit <pr> --add-label "autorelease: pending"`.

### Recovery when the label is off after a merge, or the tag does not appear

Here `v<new>` is the tag of the version that the merged pull request releases.

1. Do not merge any other release pull request.
2. Run `harness judge release-proof <pr>` on the merged pull request. If it fails, do not add the label. Ask for a decision on [the tracking issue](https://github.com/corekraft/kore/issues/3481). No later release passes until then.
3. If it passes, add the label and run `gh workflow run release.yaml --ref main`. Do this before you close any other pull request.
4. Wait until the tag `v<new>` exists.
5. If another release pull request is open, run `harness judge release-proof` on it. If it fails, close it.
