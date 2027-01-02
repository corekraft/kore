# Merging is safe

Merge each change as soon as it is ready. A merge delivers code, and it changes
no behaviour that users see. The safety pattern of the change keeps the new
behaviour off or hidden
([A change activates in stages, each on proof](../platform/change-activates-in-stages.md)).

A change is ready to merge when:

- its diff agrees with the safety pattern that it declares
- each required check is green on its exact commit
- main is green, or the change repairs main. With the flag `main-group-run` on, the change can also revert a change, or main can stay red for less than 15 minutes.

The full test suites run on main after the merge. With the flag `main-group-run` on, a group run tests the newest commit of main after 20 merges or 10 minutes. With the flag `main-group-run` on, while main stays red, merges continue for 15 minutes. With the flag on, after that time, only a repair or a revert merges. With the flag `main-group-run` on, a release needs a green group run on its exact commit. With the flag off, after a failure the next merge is the repair.

A refactor declares the pattern no behaviour change, so it is free to merge.

A change that fits no safety pattern proves itself before it merges.

owner-main decides each change to the live site, by a merge or by a release. The owner is not asked. [owner-main decides each change to the live site, and the owner is not asked](../../domains/platform-releases/decisions/0438-owner-main-decides-each-change-to-the-live-site-and-the-owner-is-not-asked.md) gives the gates.

**Activation is safe in stages.** Merge and activation are separate steps. The
merge needs green checks. Each stage of the activation needs proof.

Part of the [Changes principles](README.md).
