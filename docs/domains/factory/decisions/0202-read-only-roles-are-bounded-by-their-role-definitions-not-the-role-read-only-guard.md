---
status: accepted
summary: The role-read-only guard is removed; disallowedTools Edit, Write and NotebookEdit in the read-only role definitions bound the read-only roles and the judge, and the writer's guard-file refusal goes with the guard.
date: 2026-12-01
last-verified: 2026-12-01
---

# ADR 0202: Read-only roles are bounded by their role definitions, not the role-read-only guard

Source: [`infra/plans/16-hc-native-sessions.md` § Step 6](../../../../infra/plans/16-hc-native-sessions.md#step-6-flip-contract-and-prune)

Refines: [Agent roles run as Herdr panes from agent definitions](0078-agent-roles-run-as-herdr-panes.md), for the boundary sentence that guard hooks and deny rules are the boundary for every pane. It also names [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md), [Factory roles start from their own definitions behind a flag](0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md), [Containment comes from identities and a sandbox, not role guards](0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md) and [Writers may edit hook test files, while the hooks stay protected](0100-writers-may-edit-hook-test-files-while-the-hooks-stay-protected.md), which it does not edit.

## Context

The retro of 2026-11-28 to 2026-11-30 (817 sessions) found that the
`role-read-only` guard blocked 1,029 commands in two days, many of them reads:
`for` loops over ADR files, `git fetch origin pull/N/head`, `hc --help`. The
owner decided that the tooling causes more friction than it prevents and that
hc should own the session lifecycle ([#2676](https://github.com/corekraft/kore/issues/2676) section 10).

The guard was an enforced rule in `.claude/guardrails.yaml` (`role-read-only`,
`bash-and-file`, enforce, owned by `tools/harness/src/hook/guard-role.ts`). It
refused a read-only role's writes and merges. It also refused a writer's
writes to `skills/bin`, `.claude/hooks`, the settings files and the `.claude`
folder, which [Containment comes from identities and a sandbox, not role guards](0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md)
and [Writers may edit hook test files, while the hooks stay protected](0100-writers-may-edit-hook-test-files-while-the-hooks-stay-protected.md)
relied on. Its note records the owner's approval of 2026-11-12 and 2026-11-14:

> "Writers may edit and move hook test files, .claude/hooks/<name>.test.mjs, by the owner's approval of 2026-11-12 (#440, [Writers may edit hook test files, while the hooks stay protected](0100-writers-may-edit-hook-test-files-while-the-hooks-stay-protected.md)); the hook scripts, the settings, skills/bin and the .claude folder stay protected. The judge may run the read-only `harness judge diff` and `sed -n` with several semicolon-joined print ranges and escaped slashes (any w, W, e or r command or flag stays refused), by the owner's approval of 2026-11-14 (#417, [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md))."

[Agent roles run as Herdr panes from agent definitions](0078-agent-roles-run-as-herdr-panes.md) made guard hooks and deny
rules the boundary for every pane. [Containment comes from identities and a sandbox, not role guards](0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md)
then treated those guards as hints, moved containment to identities and a
writer sandbox, and froze guard growth. Neither names a bound for a read-only
pane once the guard goes. [#2763](https://github.com/corekraft/kore/issues/2763)
asked what should replace it, and the owner answered "option b" on 2026-11-30.
[#2770](https://github.com/corekraft/kore/issues/2770) asked under which rule
ID the writer's guard-file refusal would keep enforcing, and the owner answered
"option e" on 2026-11-30.

## Decision

1. **The `role-read-only` guard is removed, and only that rule.** That covers
   its row in `.claude/guardrails.yaml`, every finding and branch in the hook
   code that returns the `role-read-only` rule ID, and the role-read-only cases
   in the hook specs, the guard corpus and the eval fixtures. The owner decided
   the deletion in #2676 section 10 and pre-approved its guardrail steps,
   `guardrail request` and `guardrail activate` under [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md), on
   [#2780](https://github.com/corekraft/kore/issues/2780). This ADR records that
   decision. It changes no code; the removal lands in the #2676 slices.
   The files that stay are `guard-role-protected.ts`, with `checkProtected`,
   `guard-role-delivery.ts` and `guard-role-hc.ts`. Each keeps its other rules
   and loses only its `role-read-only` branches: `checkProtected` keeps the
   `secret-path` refusal for every bounded role and the `role-no-merge` refusal
   for the writer, `guard-role-delivery.ts` keeps `role-no-merge` and
   `role-worktree`, and `guard-role-hc.ts` keeps `role-hc-raw`. The writer's
   guard-file refusal is one of those branches, so it goes with the row (decision 4).
2. **A read-only role is bounded by its definition.** Each read-only role keeps
   its `tools` allowlist, which omits Edit and Write, and declares
   `disallowedTools: Edit, Write, NotebookEdit` in `.claude/agents/<role>.md`.
   The fourteen roles are advisor, answerer, challenger, evidence-freshness,
   goal-check, griller, judge, judgment, principles-review, product-lead,
   reader, release-gate, researcher and ticket-review. The writer is the only
   definition that holds Edit and Write.
3. **No other bound is added for read-only roles.** The decision does not add a
   sandbox for them, a merge-refusal rule that covers them (`role-no-merge`
   still covers delivery roles only), or a `gh` fail-closed step. Those are
   options (a), (c), (d) and (e) of #2763, and the owner did not choose them.
4. **The writer's guard-file refusal goes with the guard.** No rule ID replaces
   it, so a writer may edit `skills/bin`, `.claude/hooks` (the hook scripts
   included), the settings files and the `.claude` folder. The owner's answer on
   #2770 reads: "3: i accept the risk of skills and hooks being modified. i want
   to be lenient". This withdraws the protection that [Containment comes from identities and a sandbox, not role guards](0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md) and [Writers may edit hook test files, while the hooks stay protected](0100-writers-may-edit-hook-test-files-while-the-hooks-stay-protected.md)
   relied on for those paths.
5. **[Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) and [Writers may edit hook test files, while the hooks stay protected](0100-writers-may-edit-hook-test-files-while-the-hooks-stay-protected.md) keep their text.** They recorded exceptions for this
   rule, which go with it. #2676 section 10 asked for their updates; this ADR
   records the change instead, since it edits no accepted ADR body.
6. **Audit rules stay warn-only.** `idea-issue-close` and `bare-agent-start-hc`
   remain in audit mode, as #2676 section 12 asks.

## Consequences

- A read-only role keeps its `Bash` tool; its `tools` list omits the REPL, which
  the guard refused. Nothing in the repository
  refuses a file write, a redirect (`>`), `tee`, `cp`, `rm`, `sed -i` or a
  `git commit` made through Bash by a read-only pane. Only `checkProtected`
  still applies to those roles, and it refuses host-secret paths and searches.
  The owner accepted this Bash-write risk with option (b) on #2763. The bound
  left for a read-only role is its own discipline in its definition.
- The advisor is a read-only role, and [Factory roles start from their own definitions behind a flag](0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md)
  says the guard binds it as one "at all times". That sentence no longer holds
  once the `role-read-only` arms go (#2806, G2). The advisor is bounded by its
  definition's `disallowedTools: Edit, Write, NotebookEdit` and by
  `checkProtected`. The guard's `decision make` entry for it goes with the
  guard, so its Bash is no longer limited to that command.
  [Factory roles start from their own definitions behind a flag](0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md) is not edited; this record refines that sentence for the guard.
- A read-only role's `gh` calls run under the owner's stored login when the role
  has no role token. `IDENTITY_OF_ROLE` maps only the writer, the judge, the
  principles reviewer, the orchestrator and the advisor. The judge's merge runs
  `gh pr merge` from the lead, which holds no role token, so the recorded merges
  ran under the owner's login. The owner accepted this with option (b). Whether
  an App with `contents: read` can merge was not verified.
- The first bound is the `tools` allowlist, which already keeps Edit and Write
  out of a read-only session. The `disallowedTools` line is the second. The
  harness's `parseAgentEntry` (`tools/harness/src/session/exec-agent.ts:39-61`)
  copies only `description`, `tools`, `model` and `effort` into the `--agents`
  JSON that a spawned session receives, so `disallowedTools` does not travel on
  that path. Whether Claude Code applies the frontmatter field under
  `claude --agent` and `hc run` is not verified here, and the owner's answer
  names it as the condition.
- Writers can now change the hooks, the settings and the `.claude` folder that
  enforce the rest of the harness. The pull request review and CI are the check
  on those files, as [Writers may edit hook test files, while the hooks stay protected](0100-writers-may-edit-hook-test-files-while-the-hooks-stay-protected.md) already says for the hook tests.
- The boundary sentence of [Agent roles run as Herdr panes from agent definitions](0078-agent-roles-run-as-herdr-panes.md)
  no longer holds for read-only roles. Their bound is the definition. [Containment comes from identities and a sandbox, not role guards](0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md)'s
  identities still bound the writer and the judge.
- Reversing this needs a new guardrail activation under [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) with the
  owner's approval. A `git revert` of the removal restores the files but not
  the retired rule's approval record.
