---
status: accepted
summary: A .codex/skills/<name> link, which points into skills/, is developer tooling, while the rest of .codex/ stays product; this refines "The judge precheck treats developer tooling as no behaviour change" and cites the owner's option A on #2450.
date: 2026-11-30
last-verified: 2026-11-30
---

# ADR 0199: The judge precheck treats the .codex/skills links as developer tooling

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md)

## Context

[The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md)
lists developer tooling path by path. A skill is a link under `.codex/skills/`
whose target is the skill in `skills/`, so a PR that adds a skill, or edits one,
also changes the link. The precheck had no entry for that link: a PR that
declared `no-behaviour-change` for a skill was read as behavioural, and
PR #2448 was refused at its pinned head for that reason.

The owner chose option A on [#2450](https://github.com/corekraft/kore/issues/2450)
on 2026-11-30: add `.codex/skills/` to the judge's developer-tooling boundary.
The rest of `.codex/` was not part of that decision and stays product.

## Decision

A path under `.codex/skills/<name>` is developer tooling for `no-behaviour-change`,
the same as the skill it links into under `skills/`. The precheck matches that
path prefix and lists it as a tooling path.

Every other path under `.codex/` stays product, and so do the look-alikes that
the prefix must not catch: `.codex/config.toml`, `.codex/agents/`,
`.codex/skills-old/`, `.codex/skillsx`, `.Codex/skills/` and
`x/.codex/skills/`. No other path's classification moves.

## Consequences

- A skill link under `.codex/skills/` passes the precheck with the pattern it
  truthfully declares.
- The precheck matches the path, not the link's target. A product file placed
  under `.codex/skills/` would pass too; the judge reads the diff, the backstop
  that [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md)
  already names for test support.
- A mixed diff of `.codex/` product files and skill links still names the
  product paths.
