---
status: accepted
summary: "The judge's nonprod app flag refusals observe in audit before they refuse. Each form the reader refuses is an audit finding with its own checklist item, and the verdict stays what main gives. A flag that the released production app does not declare counts as off when nonprod declares it with the default false, which agrees with fix(harness): the pattern check does not count a flag that only an app flags.yaml declares."
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0418: The judge's nonprod app flag refusals observe in audit before they refuse

Refines: [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md). This record changes that decision for app flags, because a flag that the released production app does not declare cannot reach production through that release, so nonprod's default false is enough to count it off. [fix(harness): the pattern check does not count a flag that only an app flags.yaml declares](https://github.com/corekraft/kore/issues/9183) is a separate change to the pattern check and is not part of this record.

## Context

The judge reads each turn-on of a flag in a nonprod app flag file, `infra/environments/nonprod/flags/<app>.json`. It reads the app's `flags.yaml` at the commit that nonprod releases, and it reads prod's value of the flag. The reader refuses a turn-on in these forms:

- `undeclared`: the app's flags.yaml at nonprod's release commit does not declare the flag.
- `declaredUnreadable`: the tool cannot read what the app declares at the merge base.
- `prodUnreadable`: prod's value of the flag is neither true nor false.
- `prodOverlayUnreadable`: the prod overlay cannot be read.
- `prodOn`: prod has the flag on.
- `noFalseDefault`: prod's release does not declare the flag, nonprod's declaration does not give it the default false, and prod sets no value for it.
- `diffHoldsMore`: a nonprod app flag file in the diff has a previous path that is not a nonprod app flag file. That is a rename into nonprod's flag folder from another path, such as prod's flag file. The reader refuses each nonprod turn-on in that diff. Before the reader runs, [feature-gates.ts](../../../../tools/harness/src/judge/feature-gates.ts) passes it only the files whose path is a nonprod app flag file. Other files of the diff are not passed to the reader, so a change to any other file does not give this form.

The reader and its audit items exist only in a change whose safety pattern is `feature-flagged`, and only while the harness flag `judge-app-flag-refusals` is on in the local overlay. The flag is off by default: the catalog lists it for `local`, and the local overlay sets it to `false`.

Before this change, main holds the reader and nothing calls it, so no form changes a verdict. Without an audit window, a refusal would change the verdict at once, and no audit would show whether a refused turn-on was safe.

Main already refuses four production forms: a production overlay turn-on, a production app flag turn-on, a turn-on that no app flag file declares, and a production app flag file whose value is not true or false. Those refusals do not change.

## Decision

1. **Forms.** Each form above has its own name, and each refusal names its flag, its environment, its reason, its form and the flag file it reads.

2. **Off rule.** A flag which the released production app does not declare counts as off when nonprod declares it with the default false. The released production app does not read the flag, so a turn-on in nonprod cannot reach production through that release. The reader refuses with `noFalseDefault` when nonprod does not give the flag the default false and prod sets no value for it, and with `prodOn` when prod has the flag on. [fix(harness): the pattern check does not count a flag that only an app flags.yaml declares](https://github.com/corekraft/kore/issues/9183) asks for the same outcome in each environment: a flag declared false and named by no overlay counts as off, a flag declared true does not count as off, and a flag that an environment turns on stays a refusal. This rule agrees with those lines. It changes no pattern check.

3. **Modes.** The row `judge-app-flag-refusals` in `.claude/guardrails.yaml` is in audit. In audit, each form is an audit finding with its own checklist item, named `judge-app-flag-refusals/<form>` in the verdict's audits, such as `judge-app-flag-refusals/prod-on`. The verdict stays what main gives: a refusal in audit does not change the pattern match. In enforce, each form refuses the pattern, and the verdict names the refusal next to main's own reason.

4. **Main's refusals stay.** Each production form that main refuses today stays refused in both modes.

5. **Audit start.** The rule starts in audit. The loop moves it to enforce through `guardrail request` and `guardrail activate` after an audit window with no false refusal. The owner does not move it.

## Limits

- A refusal names a flag that a diff turns on. It does not show that the new code is behind a branch on that flag, and it does not prove the code safe.
- The reading grants no merge. Only the judge merges, and only after the precheck passes.

## Consequences

- In a change whose safety pattern is `feature-flagged`, while `judge-app-flag-refusals` is on, a nonprod turn-on in one of the forms above is listed as an audit item, and its verdict stays what main gives, until the rule is enforced. While the flag is off, which is the default, the reader does not run and nothing is listed.
- The precheck tests drive the real precheck with a fake API, with one case per form in audit and in enforce.
