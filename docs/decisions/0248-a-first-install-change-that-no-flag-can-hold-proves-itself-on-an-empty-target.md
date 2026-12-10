---
status: accepted
scope: platform
summary: A first-install change that no flag can hold declares expand-contract or branch-by-abstraction, adds a No flag line, and has a live run on an empty target before merge.
date: 2026-12-10
last-verified: 2026-12-10
---

# ADR 0248: A first-install change that no flag can hold proves itself on an empty target

Source: [Say how a first-install change that no flag can hold proves itself](https://github.com/corekraft/kore/issues/3973), [the decision](https://github.com/corekraft/kore/issues/3973#issuecomment-7570406452).

Refines: [Live proof gates activation, not merge](0077-live-proof-gates-activation-not-merge.md)

## Context

The principles review asks for a flag that is off. Some changes have an effect only when kore installs into an empty target. No flag can hold such a change. With a flag off, the first install stays broken. [feat(platform): give the vps overlay its istio-cni values file](https://github.com/corekraft/kore/pull/3969) had a live run before merge.

## Decision

1. An empty target has no install of the part that the change alters.
2. The rule applies when the change has an effect only on an install into an empty target, and no flag can hold it. If a flag can hold it, the change uses `feature-flagged`. An unrelated flag that is off is not a gate.
3. The change declares `expand-contract` or `branch-by-abstraction`, as the diff shows. There is no new pattern name. When the diff deletes a file, these patterns do not pass. Stop the use of the file in this change. Delete the file in a later pull request.
4. The pull request body has one `No flag: <one sentence>` line. It says why no flag can hold the change.
5. The pull request body has one `Live run: <URL>` line. The URL is a comment on the same pull request.
6. The live run is before merge, at the head commit. The run is on an empty target of each environment that the change alters.
7. The comment names the full head commit SHA, the date and the environment. It names each command with its exit code, and the check output. It holds no secret and no host address.
8. The run passes when the changed part installs and the check of the new behaviour passes. A later failure counts as a pass only when it clearly has a different cause. Then file a ticket for it. If you cannot tell, the run fails.
9. Record each run, also a failed run. A new head commit needs a new run. One case is different. The new head adds only a merge of main, and `mise run identity-check -- <old head> <new head> <paths>` shows `identical` for each path of the changed part and of each part that installs before it. Then the first run is still the proof. Write a new comment with the two head commit SHAs, the link to the run and the check output.
10. A render, the identity check and a run on a target that already has the part are not this proof.
11. The judge precheck checks the two lines, the link and the head commit. The judge and the principles review read the run result. They also check item 2. They refuse the change when a flag can hold it, or when it has an effect on a target that already has the part.

## Consequences

- The new checks apply only to a pull request with a `No flag:` line.
- kore-vps is not an empty target for a part that it already installed. A later change of such a part waits for [A rehearsal k3s runs in an Incus VM from the same role, built only while rehearsing](https://github.com/corekraft/kore/issues/1506). Do not remove a part from kore-vps to make an empty target.
- This record gives no consent to change a host or a cluster.
- Not verified: how a rehearsal run uses the vps overlay with a kube context that is not production.
