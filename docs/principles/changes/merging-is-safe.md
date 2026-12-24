# Merging is safe

Merge each change as soon as it is ready. A merge delivers code, and it changes
no behaviour that users see. The safety pattern of the change keeps the new
behaviour off or hidden
([A change activates in stages, each on proof](../platform/change-activates-in-stages.md)).
The one exception is a nonprod release bump that declares staged-release: it
reaches kore-nonprod at merge. The exception is open. It holds only while the
flag `judge-staged-release` is on. The points that somebody must decide first
are listed in
[A nonprod release bump declares staged-release](../../decisions/0406-a-nonprod-release-bump-declares-staged-release.md).

A change is ready to merge when:

- its diff agrees with the safety pattern that it declares
- each required check is green on its exact commit
- main is green, or the change repairs main

The full test suites run on main after the merge. After a failure, the next
merge is the repair.

A refactor declares the pattern no behaviour change, so it is free to merge.

A change that fits no safety pattern proves itself before it merges.

**Activation is safe in stages.** Merge and activation are separate steps. The
merge needs green checks. Each stage of the activation needs proof.

Part of the [Changes principles](README.md).
