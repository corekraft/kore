---
status: accepted
summary: For feature-flagged only, the judge precheck does not count a lone service name line as a quoted read of a flag.
date: 2026-12-09
last-verified: 2026-12-09
---

# ADR 0244: The feature-flagged check does not read a lone service name line as a flag

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md)

## Context

The judge precheck read a quoted Service name as a read of a flag with the same name. This blocked [Check the platform DNS node port on vps](https://github.com/corekraft/kore/issues/3402).

The rule changes the process of the delivery loop. Rule 4 of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) applies. Thus a challenger on a different model agreed before the merge.

## Decision

This rule applies to `feature-flagged` only, when the diff adds no overlay flag line. The quoted-name check ignores an added line if the trimmed line agrees with this expression:

```text
^service:\s*(["'`])[\w.-]+\1,?$
```

The constant check does not change. If a name on the line is a constant for the flag, the line counts. The `none` check keeps the old read, so the line counts there.

The overlay-line rule, the other patterns, and the `owners` path of the catalog difference do not change.

These gates stay, and each one fails closed:

- A diff that edits an overlay and adds no flag line does not match.
- The precheck must be able to read each base overlay.
- Each read flag must be off in each overlay that declares it.

The read scope narrows only as described above:

- The precheck does not read test files or test-support files.
- Each other added line with the quoted name or a constant for the flag counts, in a file that the precheck reads. In the catalog, the `owners` path can replace the added lines. Examples are a quoted key, a constant, and a line with the quoted name and more text.

## Limits

- A flag name in the code is not proof that the flag gates the code. The precheck continues to show `gating not verified`.
- The rule can pass a diff that did not pass before. An ignored line removes its flag from the set that must be off. An example is a lone line for a flag that is on in vps, together with a read of an off flag.

## Consequences

- This pull request holds the replay of the last 300 merged heads:
  - [fix(harness): do not read a lone service name line as a flag in the feature-flagged check](https://github.com/corekraft/kore/pull/4205)
- No head had a different result. Seven heads had a lone service name line. None of those names is a declared flag.
- The replay shows no effect on past heads. It does not show that the send-back count will decrease. The idea [The feature-flagged check does not read a lone service name line as a flag](../../../ideas/0193-lone-service-line-is-not-a-flag-read.md) measures that.
- The change adds no flag. A `git revert` of that pull request removes the rule. This record gives no merge permission and turns no flag on.
