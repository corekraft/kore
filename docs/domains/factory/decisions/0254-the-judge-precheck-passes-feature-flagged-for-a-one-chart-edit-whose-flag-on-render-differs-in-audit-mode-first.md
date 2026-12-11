---
status: accepted
summary: The judge precheck matches feature-flagged to a change confined to one fixtured chart when one flag-tagged toggle renders the same with its flag off and differently with it on, and the flag is off in every overlay. The rule starts in audit mode, names its fail-closed cases and its limits, and refines the identical-render record and the two flag-read records.
date: 2026-12-11
last-verified: 2026-12-11
---

# The judge precheck passes feature-flagged for a one-chart edit whose flag-on render differs, in audit mode first

Source: [Decision: Which change to the judge's pattern check lets a feature-flagged pull request pass?](https://github.com/corekraft/kore/issues/4798#issuecomment-7626793014), under [Judge precheck refuses feature-flagged for a change gated by an already-existing off flag](https://github.com/corekraft/kore/issues/2049).

Refines: [The judge precheck treats a chart template change with identical renders as no behaviour change](0208-the-judge-precheck-treats-a-chart-template-change-with-identical-renders-as-no-behaviour-change.md), [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md), and [The judge precheck matches feature-flagged to code that reads a declared off flag through its exported constant](0210-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag-through-its-constant.md). The identical-render record says that `feature-flagged` is unchanged, and this record changes that for one chart. The two flag-read records decide only from added lines of source; this record adds a render comparison for a change that the flag-read check reports as a mismatch. Those records are accepted, so this is a new record.

## Context

A change to a chart's templates that sits behind a flag renders the same bytes as its base while the flag is off. The identical-render record already treats such a change as no behaviour change, but only for the no-behaviour-change pattern. The flag-read records pass a diff that quotes or reads a flag declared off in every overlay, but they never render the chart, so they do not show that the flag gates the change.

A first option compared identical renders and nothing else. A challenger showed that this option passes any template line that no fixture executes, gated or not. It also showed that the option reaches fewer pull requests than its brief claimed, because most changes that touch a chart also touch kore code, and kore code is refused. This record takes the smaller option: the render comparison also needs one flag-tagged toggle whose flag-on render differs from its base. That condition ties only a part of the diff to the flag: the lines that the toggle's branch controls, not every edited line.

## Decision

For `feature-flagged` only, the judge precheck matches a diff when all of these hold.

1. **One fixtured chart.** Every changed path is a `templates/` file or the `values.yaml` of one chart, or a test file or golden fixture that belongs to that chart. A test file belongs to a chart when one of its `helm template` calls renders that chart. A golden fixture belongs to a chart when its file name starts with the chart's name. Kore keeps the chart's tests in `tools/kore/integration/config/`, but a spec under `tools/kore/integration/contracts/app-flags/` also renders the `golden-path-workload` chart, so a belonging test file can sit in either folder. It is the one kore TypeScript the match admits. Every changed path, on both sides of a rename, meets this rule.
2. **A tagged toggle.** The identity check's fixture table tags at least one toggle with the flag that sets it. The flag is named from the kore code that sets the toggle's value. A toggle whose flag cannot be named from that code does not count.
3. **Flag-off renders match.** With the toggle's flag off, the render leaves the toggle's value unset, as the golden-path ApplicationSet does. For the tagged toggle, `helm template` at the base and at the head prints the same bytes for each fixture. The renders include the case where every other tagged toggle is on, for both gateway shapes.
4. **Flag-on render differs.** With the toggle's flag on, the head render differs from the base render for at least one fixture.
5. **Off everywhere.** The flag is off in every overlay. The overlays are read at the base and at the head. A flag that an overlay omits is off, because the flag catalog has no default. A flag that any overlay sets to anything other than `false` fails.

The verdict keeps the line `gating not verified`, so the judge reads the diff for values that no fixture sets.

### Fail closed

The match fails, and the diff stays a mismatch, when any of these holds:

- a changed path is outside the chart's `templates/` files, its `values.yaml`, and the test files and golden fixtures that belong to it. Kore TypeScript fails the match, except a test file that belongs to the chart; `values.schema.json`, `Chart.yaml`, `crds/` and harness code each fail the match;
- a changed file is deleted, renamed, or has its mode changed;
- a `helm template` render fails on either side, or the render of a fixture is missing;
- an overlay cannot be read;
- the chart's templates use `lookup` or `.Capabilities`, because their output differs from what a render shows;
- a tagged toggle's flag cannot be named from the kore code that sets the toggle's value;
- a fixture's render with the flag off differs between base and head, in any case the rule tests;
- no fixture's render with the flag on differs between base and head;
- the flag is not off in every overlay.

## Audit mode

The rule is a new guardrail row, `judge-render-gate`, in [`.claude/guardrails.yaml`](../../../../.claude/guardrails.yaml). It starts in audit mode, as [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) requires for a changed guardrail. No new harness flag is added, because audit mode is the off state.

- In audit mode, the precheck runs the comparison only where the flag-read check reports a mismatch. The verdict does not change: a diff that the existing rules refuse stays a mismatch. Where the match would pass, the report lists an audit finding that names the toggle and its flag. An audit finding never fails the check. A refusal writes no finding.
- The rule records its would-pass findings in its audit window. It counts them the way the upstream gate counts its events, under [The judge precheck matches feature-flagged to a diff gated upstream by a refusal](0233-the-judge-precheck-matches-feature-flagged-to-a-diff-gated-upstream-by-a-refusal.md). A refusal writes no finding, so it does not count toward the move to enforce.
- A missing row, or a mode other than `enforce`, reads as audit. A rule that is not listed blocks nothing new.
- A move to enforce follows rule 5 of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), after the audit window shows no false positive.

The rule is not yet built. This record states the rule and its audit mode; the build follows in later changes.

## What the renders do not prove

A render comparison shows what `helm template` prints for each fixture. It does not show the following.

- **That the edit sits behind the toggle.** A differing flag-on render shows that some part of the diff changes output when the toggle is on. It does not show that every edited line sits in a branch the toggle controls.
- **Values no fixture sets.** A branch that no fixture reaches is not checked. This includes a branch that another flag turns on in some overlay, because the fixtures do not model each overlay.
- **Real inputs.** A value file or a service record that no fixture carries is not checked.
- **Other release names and namespaces.** Each render uses one release name and one namespace. A template that reads `.Release` can change a cluster that the renders do not show.
- **What a cluster does.** A render is output text. It does not show how a cluster applies it, what a `crds/` change does, or what a value set that `values.schema.json` now refuses would break.
- **Merge permission or activation.** The match grants no merge, and no flag is turned on. The live-run proof that AGENTS.md requires before a flag turns on still applies, and only `harness flag activate` turns a platform flag on.
- **Any pull request.** This record frees no pull request by itself. [fix(golden-path): set the safety defaults grace period to 45 seconds](https://github.com/corekraft/kore/pull/4746) is one case the rule may fit, but nothing is built, and in audit mode the rule changes no verdict.

## Consequences

- The rule reaches only a change confined to one chart's templates, values file, tests and golden fixtures, with a flag-tagged toggle. Most changes that also touch kore code stay refused.
- The fixture table gains a flag tag for each toggle that a flag controls. A new flag-gated toggle means a new tag and a new fixture that sets it.
- The verdict keeps `gating not verified` on every match, so a reader of a pass knows that values outside the fixtures are not proven.
