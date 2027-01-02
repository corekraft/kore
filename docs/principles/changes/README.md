# Changes principles

How a change lands in Kore. Each line gives the rule in short, and its link holds
the full rule.

- **[Merging is safe](merging-is-safe.md).** Merge a change when its diff agrees with its safety pattern, its required checks are green, and main is green or the change repairs main. With the flag `main-group-run` on, merges also continue for 15 minutes while main stays red. The full test suites run on main after the merge. With the flag `main-group-run` on, a release needs a green group run on its exact commit. Activation is a separate step, and it is safe in stages.
- **[Record each significant change as a decision](record-significant-decisions.md).** Write an ADR that gives the context, the decision and the reason. When it refines an earlier decision, name that decision and say why.

Back to [`AGENTS.md`](../../../AGENTS.md).
