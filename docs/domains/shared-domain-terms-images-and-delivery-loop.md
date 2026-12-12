# From Images

The [context map](context-map.md) links to this file.

**Distroless runtime image**:
The image an application runs in, holding no shell and no package manager. Images may be built in any stage, but only a distroless one runs.
_Avoid_: Slim image, minimal image

# Delivery loop

**ADR**:
An architecture decision record in `docs/decisions`: one numbered Markdown file
holding a decision, the context behind it and its consequences, listed in
`docs/index.md`.
_Avoid_: Design doc, decision log

**Idea**:
A proposed change, stated with the outcome it is expected to produce. The
start of the delivery loop.
_Avoid_: Feature request, task

**Safety pattern**:
The declared reason a change is safe to land on trunk: no behaviour change,
feature flagged, dark launched, branch by abstraction, or expand and contract.
A change that none of these fits declares `Safety pattern: none` with one
`Reason:` line instead; none is the lack of a pattern, not a sixth one, and
the judge matches it only for a revertable fix its own test proves
([ADR 0224](../decisions/0224-a-change-no-pattern-fits-declares-none-with-one-reason.md)).
_Avoid_: Merge strategy

**Two-way door**:
A change or decision that is behind an off flag or changes no behaviour, is
undone completely by a revert, has no external effect and destroys or
supersedes nothing. Something other than its author judges it so.
_Avoid_: Low-risk, safe decision

**One-way door**:
A change or decision that fails any part of the two-way-door test. It never
takes a default and waits for the owner.
_Avoid_: Risky change

**Decision brief**:
The one-page form in which a decision reaches the owner: question, options,
evidence, recommendation, reversibility and what was tried to make it
reversible, what it unblocks, and its default if it is a two-way door.
_Avoid_: Proposal, RFC

**Default on silence**:
A two-way-door decision taking its recommended option when the owner has not
answered by its stated date.
_Avoid_: Auto-approval, lazy consensus

**Owner inbox**:
The one place the owner reads decisions waiting for them, sorted by how many
items each unblocks.
_Avoid_: Owner queue, needs-the-owner list
