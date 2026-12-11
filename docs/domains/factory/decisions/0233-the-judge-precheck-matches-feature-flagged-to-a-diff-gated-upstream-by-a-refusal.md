---
status: accepted
summary: A feature-flagged diff whose only gate is a refusal on a flag declared off in every overlay matches the precheck. In audit mode the match reports a would-pass and changes no verdict. The loop cannot move the rule to enforce today, and the work stopped until the audit window counts 10 would-pass pull requests.
date: 2026-12-08
last-verified: 2026-12-11
---

# ADR 0233: The judge precheck matches feature-flagged to a diff gated upstream by a refusal on a declared off flag

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md), and [The judge precheck matches feature-flagged to code that reads a declared off flag through its exported constant](0210-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag-through-its-constant.md). Both read the added lines of a diff. This record reads the gate that the diff calls, at the merge base and at the head. The patterns are declared by [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md), and the audit mode follows [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md).

## Context

The precheck matches `feature-flagged` only when an added line names a flag that is off, or reads one through a constant ([Judge precheck refuses feature-flagged for a change gated by an already-existing off flag](https://github.com/corekraft/kore/issues/2049)). A change can sit behind a flag that already exists and is off, with no added line that names it. The diff then calls a function that refuses while the flag is off. The clearest case is [feat(cli): wire data backup, clone and openbao-restore into the data command](https://github.com/corekraft/kore/pull/3197). Its routing line adds no flag read. The function it calls refuses with the message "is gated by the flag database-backups", and that flag is off in every overlay.

No code adds a flag read for this rule. The check reads a refusal that already exists in the base.

## Decision

For `feature-flagged` only, when the precheck finds no overlay flag line in the diff, the match below applies. It runs only when the two rules above do not match.

1. **Overlay edits stop the match.** The reading that accepts an overlay edit, a `componentValues` addition or no change to a value, runs only while `judge-overlay-layers` is on. The flag is off in the local overlay, so today any overlay edit is a mismatch.
2. **The gate is a function the diff changes.** It is declared once, as `function NAME(` or `export function NAME(` at the start of a line, indented or not, in a non-test source file the diff changes. Its text is read at the merge base and at the head.
3. **An added line calls the gate.** The call is `NAME(` as a whole identifier, outside comments, strings and declarations. A call after a dot does not count. An added call does not count when its hunk also removes a line that holds a call. The call counts only when it sits in the gate's file, or the caller imports the name from that file.
4. **The gate refuses first.** At the base, the first statement of the gate's body is a `throw`. Quoted names in that statement that an overlay declares are the gate's flags.
5. **The flags are off everywhere.** At least one flag is declared in an overlay, and every overlay that declares it gives `false`.
6. **The head refuses on the same off flags.** At the head, the same function is declared once, and its first statement is a `throw` that names the same off flags. Flags that are on are not compared.

The match states the gate and its flags in the hint `upstreamGates`. The match and the mismatch both list `gating not verified` for the judge.

### What the match concludes

The match concludes one thing: the diff adds a call to a function whose first statement refuses on flags that are off in every overlay. It concludes nothing about the rest of the diff, and it does not prove that the call is live. The judge reads the rest of the diff.

### Audit mode

The rule is the guardrail row `judge-upstream-gate` in [`.claude/guardrails.yaml`](../../../../.claude/guardrails.yaml), and it starts in audit.

- In audit, the precheck reports a `judge-upstream-gate` finding that names the gate's file, its name and its flags, and says it would pass. The verdict does not change, and the finding never fails the check.
- In enforce, the match passes the pattern.
- A missing row, or a mode other than `enforce`, reads as audit.

### Moving the rule to enforce

The loop moves the row with `guardrail promote`. It does not use `guardrail request` and `guardrail activate`. The rule note in `.claude/guardrails.yaml` is wrong, because it names `guardrail request` and `guardrail activate`. Promote cannot succeed for this rule today:

- Promote refuses unless the audit window has at least five warnings and every one is heeded (`tools/harness/src/guardrail/evidence.ts`).
- A warning is heeded only when the newest judge result before the merge is a pass at the merged head (`tools/harness/src/hook/retro-audit-window.ts`).
- The judge records a pass for this rule only in enforce (`tools/harness/src/cli/judge-shared.ts`).

So every merged warning reads as overridden, and promote refuses. The rule stays in audit.

### Status of the work

The replay decision, [Make judge-upstream-gate safe to enforce, then move it to enforce](https://github.com/corekraft/kore/issues/3954#issuecomment-7625774298), found 0 would-pass pull requests in 2206 commits of main. It stops the sample wiring and slices C and D, and it closes that ticket as not planned. Plan them again only if the audit window counts 10 would-pass pull requests, and then run C and D before any move to enforce. The idea that enforces the rule records the replay in full: [the idea that enforces it](../../../../docs/ideas/0142-judge-upstream-gate-enforced.md).

### Fail closed

Each of these is a mismatch, and none writes a finding:

- an overlay edit the reading does not accept, or an overlay that cannot be read;
- an added overlay flag line, which the existing overlay rule decides alone;
- the gate is not in a changed file, is declared twice, or is declared in no file;
- no added line calls the gate, or the only calls are on removed, context, test, comment, string or declaration lines;
- an added call sits in a hunk that also removes a call;
- the only calls are to a same-named function in another file, or to a name the caller does not import from the gate's file;
- the body does not close, or its first statement is not a `throw`;
- the first statement names no flag that is off in every overlay;
- the head does not refuse on the same off flags as the base;
- reading a changed file fails with an error other than not-found, which stops the precheck.

### Limits

- **A refusal that names a flag does not read it.** The rule accepts a gate that refuses first, whatever the flag's value is.
- **The match does not check where the call sits.** It does not read a call inside a condition or a `try` block, an argument that runs before the call, a default parameter, or a helper that the thrown expression calls. A diff that changes live behavior beside the call still matches.
- **A call in a different hunk from a removed call still counts.** The check compares only the hunk of the added call with the removed calls in that hunk.
- **Only a direct import counts.** A caller that reaches the gate through a re-export is not followed, so it stays a mismatch.
- **Only a gate in a changed file counts.** A gate in an unchanged file is not read.
- **Quoted names only.** A flag named through a constant is not read in the refusal.
- **Strings can cut the reading short.** A brace or a semicolon inside a string can end the body or the statement early, at the base and at the head.
- **No merge and no flag turned on.** The match grants no merge. Only `harness flag activate` turns a flag on, under [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md).

## Loop change

This record changes the advisor's matcher, which [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) (rule 4) treats as the loop's own process. Its author and a challenger on a different model must agree before the change merges.

## Consequences

- A change behind a flag that is off in every overlay, which calls a refusal naming that flag first, reports a would-pass in audit. The report says only that the call refuses.
- Every `feature-flagged` precheck reads each changed non-test source file at the merge base and at the head, which adds up to two contents reads per file. A read that fails with an error other than not-found stops the precheck.
- No verdict changes while the rule is in audit. A merge of such a change still needs the owner's approval.

## Correction, 2026-12-11

The first version of this record made three claims that the code does not support.

- **The enforce condition.** The old condition was "once its audit window shows no false positive". The new condition is that the audit window counts 10 would-pass pull requests, and the whole-diff and parsed-reading checks are planned again before the move. The reason: the replay over main found 0 would-pass pull requests, so a sample cannot come from history, and the cases below show that the match passes more than the first version said.
- **The route.** The first version named no command for the route. The version on origin/main names neither `guardrail request` nor `guardrail activate`. The route is `guardrail promote`, which cannot succeed for this rule today, as the section above shows.
- **The proof and the fail-closed claims.** The first version said that the added call can only refuse, that nothing the diff adds runs after such a call, and that the check fails closed on the cases it listed. The check passes the cases below, and the limits and the fail-closed list now say what it reads. The rule stays in audit.

### Cases the check passes

Each case passes the match, because the check does not read it. Each can change live behavior with every flag off:

- a call inside a `try` block or a condition, beside new work that runs without the call;
- a call whose argument has an effect, such as `restore(await purgeAllVolumes())`;
- a default parameter with a side effect, which runs before the gate's body;
- a helper that the thrown expression calls, rewritten to do work;
- a live handler moved into the gate's file, beside one call;
- a working call replaced by the refusing call, when the two sit in different hunks;
- a refusal that names a flag that is on beside a flag that is off.
