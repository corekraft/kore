---
status: accepted
summary: The heavy run judges its command with the rules that a direct call meets, from the caller's folder, and its refusal of a wrapper or a shell expansion starts in audit.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0392: The heavy run judges its command as a direct call does, and its wrapper refusal starts in audit

Source: [guard:role-worktree refuses a writer the shared heavy lock](https://github.com/corekraft/kore/issues/8721)

Refines: [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) and [A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md)

## Context

A writer's command that needs the shared heavy lock cannot run as a direct call, because the role guard refuses a writer's write outside its worktree and a writer's command that would merge or activate. The owner needs a way to take the lock and then run the command, with no loosening of the guard.

A run under the lock starts a second program, so the guard cannot read what that program does from the outer command alone. Without a rule for that case, a writer could hand the guard a command that the guard does not judge.

## Decision

The heavy run takes the shared lock, then runs its command in the caller's folder, inside the worktree. The heavy run and its command land in a later change. This change holds only the guard side. The guard judges the command after the separator, from the caller's folder, with the same rules that it applies to a direct call. The guard also judges the assignments in front of the launch with it. It judges its command in each folder in which the command may run. These refusals are enforced from the start, because no command uses the heavy run yet. A refusal that a direct call would receive is a refusal of the heavy run.

The guard adds two rules. It refuses a command after the separator that runs another program, or that contains a shell expansion, because the guard cannot see what that command does. Its refusal names the plain form of the command to run instead.

The rule `heavy-run-form` refuses a heavy run with no command, that is one with no `--` before its command or with nothing after the `--`. The guard cannot judge what such a run would do. It starts in enforce, so the refusal stops that one command before it runs, and it gives no warning that would let the command run. A help request is not a heavy run with no command, so the guard allows it. The same rule also refuses a heavy run when its cd is not in the one form that the guard reads. That form is `cd <plain path> && <the heavy run command in full> -- <command>`, as the first command of the line, with no other `cd`, `pushd`, `popd`, `source`, or `.` as a command in the line. The guard reads one form. It does not run the shell to find the folder. That case stays a refusal and does not start in audit: the guard cannot judge the command, and a warning would let it run. The guard does not read quotes, so it refuses a text that quotes a heavy run in a substitution. The caller puts that text in a file.

A heavy run takes one exact form. Only assignments and shell keywords may stand in front of the launch. The launch is the harness script, then harness heavy-run, then `--`, then the command, or `node` with the harness script directly after it. A redirect stands only after the command.

The rule `heavy-run-form` refuses a heavy run behind any other word, such as `env`, `sudo`, `timeout`, `mise` or a redirect. Its message says: Start the heavy run itself, without another program in front. The one form is `<the heavy run command in full> -- <command>`, with redirects only after the command. Put a text that only names this command in quotes.

The guard also refuses a command that names the launch words as unquoted arguments, and quotes fix it. Two launches stay allowed: `node` with the harness script directly after it, and the script of `bash -c` or `eval`.

The rule `heavy-run` starts in audit. In audit, the rule gives a warning and the command still runs, as [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) says for a changed guardrail. Each rule that judges the command keeps its own mode. The rules that already apply to a direct call are not in audit because of this decision.

The heavy run also refuses a command that names the heavy lock folder, because a writer must not be able to name, move or delete the lock. This refusal starts in enforce and is not a rule of the guard: it is the run's own check, and it stops that one command before it runs. It lands with the heavy run in the later change, so this change adds no code for it.

The audit window ends when the audit shows no false refusal, and the loop moves the rule to enforce by its own pull request, as rule 5 of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) allows, under [A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md).

## Consequences

- A writer's command after the separator is judged as a direct call is judged, so no role can reach a write that its direct call refuses.
- A command that needs a wrapper or a shell expansion warns until the rule moves to enforce. The warning names the plain form to run.
- A heavy run from a subfolder judges its command from that folder, as the shell does. A relative path that leaves the worktree is refused as a direct call is refused.
- A pull request that moves the rule to enforce declares its own safety pattern and records the audit counts.
