---
status: accepted
summary: A GitHub issue form under .github/ISSUE_TEMPLATE runs nothing in a cluster or for a user, it only shapes the tracker, so the judge precheck counts a form at the issue-template root as developer tooling; this refines "The judge precheck treats developer tooling as no behaviour change".
date: 2026-11-29
last-verified: 2026-11-29
---

# ADR 0196: The judge precheck treats issue forms as developer tooling

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md)

## Context

[The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md)
lists developer tooling path by path, and each later addition has its own
ADR ([0102](0102-the-judge-precheck-treats-mise-toml-as-developer-tooling.md),
[0103](0103-the-judge-precheck-treats-the-kore-lint-config-as-developer-tooling.md),
[0110](0110-the-judge-precheck-treats-the-pr-declaration-workflow-as-developer-tooling.md),
[0129](0129-the-judge-precheck-treats-the-opt-in-footprint-and-ingress-measurement-helpers-as-developer-tooling.md)).
The decision brief issue form under `.github/ISSUE_TEMPLATE` is filed for each
owner decision. A change that only adds or edits such a form declared
`no-behaviour-change`, which is true, and the precheck read it as behavioural,
because no listed path covers it.

## Decision

The precheck counts a GitHub issue form as developer tooling: a `.yml` or
`.yaml` file directly under `.github/ISSUE_TEMPLATE/`. A file in a deeper
folder, or one with another suffix, stays product. An issue form runs nothing
in a cluster and nothing for a user; it only shapes what is filed in the
tracker.

## Consequences

- A form change can declare `no-behaviour-change` and pass the precheck.
- A form cannot be used to smuggle a product change: the rule covers the form
  file only, and the judge still reads the diff.
- The rule is closed to the issue-template root. Any other `.github` path is
  judged by the existing rules.
