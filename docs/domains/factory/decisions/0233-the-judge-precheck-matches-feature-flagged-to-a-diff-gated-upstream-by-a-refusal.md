---
status: accepted
summary: A feature-flagged diff whose only gate sits upstream of it matches when a function the diff calls refuses first on a flag declared off in every overlay. The rule starts in audit mode, so it reports a would-pass and changes no verdict. This names how the check reads the gate, what it does not prove, and the cases it passes although the diff changes behavior.
date: 2026-12-08
last-verified: 2026-12-11
---

# ADR 0233: The judge precheck matches feature-flagged to a diff gated upstream by a refusal on a declared off flag

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md), and [The judge precheck matches feature-flagged to code that reads a declared off flag through its exported constant](0210-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag-through-its-constant.md). Both read the added lines of a diff for the flag they name. This record reads the gate the diff calls, at the merge base and at the head, and refuses a diff that has no such gate. The patterns are declared by [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md), and the audit mode follows [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md).

## Context

The precheck matches `feature-flagged` only when an added line names a flag that is off, or reads one through a constant ([Judge precheck refuses feature-flagged for a change gated by an already-existing off flag](https://github.com/corekraft/kore/issues/2049)). A change can sit behind a flag that already exists and is off, with no added line that names it. The gate is then upstream of the diff. The diff calls a function that refuses while the flag is off, and the new code is reached only through that call. Several pull requests waited on an owner merge for this reason, as the ticket lists. The clearest is [feat(cli): wire data backup, clone and openbao-restore into the data command](https://github.com/corekraft/kore/pull/3197). Its routing line `backup: async () => dataBackupCommand()` adds no flag read. The function it calls already refuses with the message "is gated by the flag database-backups", and that flag is off in every overlay.

The owner's principle, from [the decision on the route for the registry copy pull request](https://github.com/corekraft/kore/issues/3183), is that a feature flag makes a change safe: while the flag is off, the linked change does not act, so the logic can be reviewed on its own. The owner chose a new record under that principle, fail closed, with audit mode first.

No code adds a flag read for this rule. The check reads a refusal that already exists in the base, and the change adds no line that reads a flag without a function.

## Decision

For `feature-flagged` only, when the precheck finds no overlay flag line in the diff, the match below applies. It is read after the two rules that [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md) and [The judge precheck matches feature-flagged to code that reads a declared off flag through its exported constant](0210-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag-through-its-constant.md) already apply, and it runs only when they do not match.

1. **Every overlay is readable, and an overlay edit is read.** Rules 1 and 2 of [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md) still hold. An overlay edit that the existing reading accepts, a `componentValues` addition or no change to a value, does not stop this match. Any other overlay edit does.
2. **The gate is a function the diff changes.** The gate is a function declared exactly once, as `function NAME(` or `export function NAME(` at the start of a line, indented or not, in a non-test source file that the diff changes. An indented declaration counts, so a function of that name nested inside another can be the gate. Its source is read at the merge base and at the head, through the contents API.
3. **The diff calls the gate.** An added line of non-test source calls `NAME(` as a whole identifier, once comments, string literals and declarations are removed from the line. A call after a dot does not count, a line that declares `function NAME(` does not count, and neither does a method signature. An added line does not count when its hunk also removes a line that holds a call, so a call that replaces a working one does not match. A call counts for a gate in one of two ways only: the call sits in the gate's own file, or the caller imports the name from the gate's file. An import is a relative `import { ... } from "<path>"` in the caller's head text, and its path, without its extension, resolves to the gate's file without its extension. An alias counts by the name it imports. A call to a function of the same name in another file does not count, and neither does a name the caller imports from another module.
4. **The gate refuses first.** At the base, the body of the gate is found by matching the parentheses of its signature, then the braces of its body. Its first statement is a `throw`. That statement runs to its first `;`. Inside it, the check takes each quoted name (`"x"`, `'x'`, or a template literal with no `${`) and keeps those that name a flag declared in an overlay.
5. **The flag is off everywhere.** At least one kept name is declared by an overlay, and every overlay that declares it gives `false`. This is rule 4 of [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md).
6. **The refusal holds at the head.** At the head, the same function is declared once and its first statement is a `throw` that names the same flags. A diff that removes the refusal, or changes its flags, does not match.

The match states the gate and its flags in the hint `upstreamGates`. Both the match and the mismatch list `gating not verified` for the judge, as [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md) does.

### What the check reads

The check does not run the code. It reads the text of the gate from the base and from the head, and the text of the callers from the head. From that text it proves four facts:

- The diff adds a call to the gate. Rules 2 and 3 find an added line that calls the gate's name, with comments, strings and declarations removed. The call sits in the gate's file, or the caller imports the name from it. A same-named function in another file is not the gate. The check does not read whether the call is live. It does not read a call inside a `try` block or a condition, an argument that runs before the call, or whether the call is new rather than moved.
- The gate refuses before its own body does anything. Rule 4 reads the first statement of the body, which is a `throw`. The check does not read the gate's parameter defaults, which run before the body, and it does not read any helper that the thrown expression calls.
- The refusal names a flag that is off wherever it is declared. Rule 5 reads the overlays at the base.
- The refusal survives the change. Rule 6 reads the gate again at the head and requires the same flags. It does not compare any other part of the gate, and it does not compare the rest of the diff.

From these facts the check concludes one thing: the diff adds a call that reaches a refusal on flags that are off in every overlay, and that refusal ends the gate before its body runs. The check concludes nothing about the rest of the diff. It reads no other changed line. A diff can change live behavior beside the call, delete live code, or change a chart or a workflow, and still match. The owner's principle covers only the path through the call, and the judge reads the rest of the diff.

### Audit mode

The rule is a new guardrail row, `judge-upstream-gate`, in [`.claude/guardrails.yaml`](../../../../.claude/guardrails.yaml), and it starts in audit mode, as [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) requires for a changed guardrail.

- In audit mode, the precheck computes the match. The verdict does not change: a diff that the existing rules refuse stays a mismatch. The report lists an audit finding, `judge-upstream-gate`, that names the gate's file, its name and its flags, and says it would pass. An audit finding never fails the check, and it reports only that the call refuses.
- In enforce mode, the match counts as the pattern matching, and the verdict passes the pattern.
- A missing row, or a mode other than `enforce`, reads as audit. A rule that is not listed blocks nothing new.

The loop, not the owner, moves the row to enforce, through `guardrail request` and `guardrail activate`, under [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) (rule 5). The loop does so only when the audit window counts 10 would-pass pull requests, each with no false positive over a closed 14-day window. When the count is reached, the loop plans again and merges the whole-diff and parsed-reading checks of [Make judge-upstream-gate safe to enforce, then move it to enforce](https://github.com/corekraft/kore/issues/3954) before it moves the row. A replay over the first-parent commits of main, on 2026-12-11, counted 0 would-pass pull requests, so the row stays in audit. The measures are in [the idea that enforces it](../../../../docs/ideas/0142-judge-upstream-gate-enforced.md).

### Fail closed

Each of these is a mismatch, and none of them writes an audit finding:

- an overlay is edited in a way the existing reading does not accept, or an overlay cannot be read;
- the diff adds an overlay flag line, which the existing overlay rule decides alone;
- the gate is not in a file the diff changes, or it is declared twice, or it is declared in no file;
- no added line calls the gate, or every call is on a removed line, a context line, a test, a comment, a string, or a declaration;
- an added call sits in a hunk that also removes a line holding a call, so it replaces a working one;
- the only calls are to a same-named function in another file, or to a name the caller does not import from the gate's file, including a caller that is a new file, whose import is not read;
- the body does not close, or its first statement is not a `throw`;
- the first statement names no flag that is off in every overlay;
- the head does not refuse on the same flags as the base;
- a read of a changed file fails with an error other than not-found, which stops the precheck.

### Cases the check passes

The check does not fail closed on the cases below. Reading the matcher shows that it checks none of them. Challengers on [fix(harness): precheck matches feature-flagged to a diff gated upstream by a refusal](https://github.com/corekraft/kore/pull/3850) ran them on diffs and saw enforce pass each one. Each can change behavior with every flag off:

- a call inside a `try` block or a condition, beside new work that runs without the call;
- a call whose argument has an effect, such as `restore(await purgeAllVolumes())`, because the argument runs before the gate;
- a default parameter with a side effect on the gate, which runs before its body;
- a helper that the thrown expression calls, rewritten to do work;
- a function of the gate's name nested inside another function, which throws, while the exported constant of that name that the caller imports does live work;
- a live handler moved into the gate's file, with changed arguments, beside one call;
- a live file deleted, or a chart value or workflow changed, beside the call;
- a working call replaced by the refusing one, when the removed call and the added call sit in different hunks;
- a refusal that names a flag on in some overlay beside a flag off in every overlay. The check drops the flag that is on, so the match stands.

## Limits

- **The check does not prove placement, and it reads only the call lines and the gate's first statement.** The judge reads the diff for placement and for every change that is not a call line.
- **A refusal that names a flag does not read it.** The gate in [feat(cli): wire data backup, clone and openbao-restore into the data command](https://github.com/corekraft/kore/pull/3197) names `database-backups` in its message and never reads the flag. It refuses whatever the flag's value is. The rule accepts such a gate only because it refuses first. Turning the flag on is a later change with its own ticket and its own live proof, and this rule does not cover it.
- **Only a direct import counts.** A caller that reaches the gate through a re-export, such as a barrel file, is not followed, so it stays a mismatch.
- **Only a gate in a changed file counts.** A gate in an unchanged file is not read. The check then reports a mismatch, which is the fail-closed choice.
- **A gate that reads a flag and refuses later is not matched.** The registry copy in [the pull request that adds the legacy signature tags](https://github.com/corekraft/kore/pull/3179) reads its flag inside an `if` before its `throw`, in a caller that the diff does not call. That shape stays a mismatch until a later record reads it.
- **Quoted names only.** A flag named through a constant is not read by this rule, as [The judge precheck matches feature-flagged to code that reads a declared off flag through its exported constant](0210-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag-through-its-constant.md) reads constants only in the added lines.
- **Strings can cut the reading short.** A brace or a semicolon inside a string can end the body or the statement early. The statement ends at the first semicolon, even inside a string, at both the base and the head. A cut hides the names after it from the base-to-head comparison, so a change to those names still matches. The judge reads the diff.
- **No merge permission and no flag turned on.** The match grants no merge. Only `harness flag activate` turns a flag on, under [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md).

## Loop change

This record changes the advisor's matcher, which [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) (rule 4) treats as the loop's own process. Its change is a harness idea with a primary metric and a window, [the idea that enforces it](../../../../docs/ideas/0142-judge-upstream-gate-enforced.md). Its author and a challenger on a different model must agree before the change merges.

## Consequences

- A change that sits behind a flag already declared off in every overlay, and calls a refusal that names that flag first, reports a would-pass in audit mode. That report says only that the call refuses. Once the row is enforced, it passes the pattern, as [feat(cli): wire data backup, clone and openbao-restore into the data command](https://github.com/corekraft/kore/pull/3197) would have.
- The precheck reads each changed non-test source file at the merge base and at the head for each `feature-flagged` precheck, which adds up to two contents reads per such file. A read that fails with an error other than not-found stops the precheck, so the precheck fails closed on it. Every `feature-flagged` precheck now makes these reads, including one whose older rule already matches.
- No verdict changes until the row is enforced. Until then the owner's approval is still needed for a merge of such a change.

## Correction, 2026-12-11

The first version said that the added call can only refuse, that nothing the diff adds runs after such a call unless it is reached through another path, and that the check fails closed on the cases it listed. Those claims were wrong. Challengers on [fix(harness): precheck matches feature-flagged to a diff gated upstream by a refusal](https://github.com/corekraft/kore/pull/3850) showed diffs that match and that change live behavior with every flag off. The proof facts, the fail-closed list, the cases that pass and the limits above now say what the check reads and what it passes. The change is to the text only, and the rule stays in audit.
