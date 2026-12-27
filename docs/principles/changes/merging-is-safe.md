# Merging is safe

Merge each change as soon as it is ready. A merge delivers code, and it changes
no behaviour that users see. The safety pattern of the change keeps the new
behaviour off or hidden
([A change activates in stages, each on proof](../platform/change-activates-in-stages.md)).

A change is ready to merge when:

- its diff agrees with the safety pattern that it declares
- each required check is green on its exact commit
- main is green, or the change repairs main

The full test suites run on main after the merge. After a failure, the next
merge is the repair.

A refactor declares the pattern no behaviour change, so it is free to merge.

A change that fits no safety pattern proves itself before it merges.

One recorded exception: a release that holds anything of the live site merges only after the owner's yes ([A release merges without the owner's yes only when it holds nothing of the live site](../../domains/platform-releases/decisions/0438-a-release-merges-without-the-owners-yes-only-when-it-holds-nothing-of-the-live-site.md)). This holds for a release and for each other merge that changes the live site, but not for a product activation through its recorded gates.

**Activation is safe in stages.** Merge and activation are separate steps. The
merge needs green checks. Each stage of the activation needs proof.

Part of the [Changes principles](README.md).
