# Factory lab expectations

The lab cases the factory roles passed in the herdr lab, each in `<role>/expectations.md`, kept unchanged as the record of what each role was proven against. The definitions themselves were deleted on 2026-11-30 (owner): the lab-graduated roles (answerer, evidence-freshness, goal-check, griller, release-gate, ticket-review) live in `.claude/agents/`, the live advisor, reader, writer and principles-review keep their `.claude/agents/` definitions, and the orchestrator has none, as `orchestrate tick` is being removed (#2668). Improve a live definition only from lab misses against these expectations.

The principles-review file also holds the light-path cases under its “Light path” heading. They are a bar not yet passed: the light judge must pass them in three consecutive runs before the `light-path` flag turns on, so they are not yet part of the record of passed cases. Run one run of the bar with `node .claude/evals/eval.mjs --kind light`. Each case runs once on the judge definition in `.claude/agents/judge.md`, on Sonnet at medium effort, with its diff seeded. The command prints the head it ran on and exits non-zero when one case misses.

<details><summary>Before 2026-11-30</summary>

# Factory agent definitions (behind factory-roles)

**Since 2026-11-30 (owner):** the six factory-only roles (answerer, evidence-freshness, goal-check, griller, release-gate, ticket-review) are live in `.claude/agents/`, where both `session spawn` and `hc run claude --agent <role>` read them. The live advisor, reader, writer and principles-review keep their `.claude/agents/` definitions, which carry the Kore rules added since; the orchestrator stays here, as `orchestrate tick` does its work. This folder keeps the lab definitions and expectations; `factory-roles` still binds the guard groups.

Behavioural definitions for the eleven roles of the expectations-first software
factory, graduated from the herdr lab where every case passed in three
consecutive runs. Each role has an `agent.md` (its front matter, its job and an
`## In Kore` section with the harness commands it runs) and an
`expectations.md` (the lab cases it passed, unchanged during tuning).

These files are **dark until the `factory-roles` flag is on** in the local
overlay (idea 0090, #2019). Off, `session spawn`, `session tier` and
`session exec` read only `.claude/agents/`, a factory-only role is refused with
the flag named, and no live role changes. On, those commands read
`.claude/factory/<role>/agent.md` for each of the eleven roles, the four live
ones (advisor, reader, writer, principles-review) included. The definitions stay
here, outside `.claude/agents/`, because Claude Code loads that directory as
project subagents: a factory writer there would be live in every session, and
would clash with the live writer of the same name.

- Each role has a guard group in `tools/harness/src/hook/guard-roles.ts` and
  bypass-corpus cases in `guard-corpus-factory.ts`. Every role but the writer is
  read-only. The advisor, answerer and evidence freshness may consult a reader
  (`session spawn --role reader`, then `session wait`) and start nothing else.
  The advisor keeps `decision make`, and the guard binds it only while the flag
  is on, so the live advisor runs as before.
- The four live roles keep their harness commands (`decision make`,
  `review post`, `pr open`, `pr check`, `session report`) in `## In Kore`.
- The griller is bound read-only like the rest, so the issue writes of
  `/to-spec` and `/to-tickets` are refused under the guard and reported as a
  blocked stage. Letting it file tickets needs its own guard case first.
- The lab cases run as the opt-in `factory` eval kind:
  `node .claude/evals/eval.mjs --kind factory` (`.claude/evals/factory.json`).
- Later steps turn on the flag their ADR names: `factory-orchestrator`
  ([The orchestrator asks the advisor when no rule picks the next step](../../docs/domains/factory/decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md)), `factory-merge` ([A deterministic merge tool merges on the principles review verdict](../../docs/domains/factory/decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md)), the release gate's clearance in
  `flag activate` ([Local proof clears a flag for every non-local environment](../../docs/domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)); goal check records outcomes ([Goal check decides an idea's outcome from observed evidence](../../docs/domains/factory/decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md)).

Open work is tracked as ideas: the roles under `session spawn` (idea 0090,
#2019), the orchestrator's handoff to the advisor (0091, #2020), the merge on
the principles review verdict (0092, #2021), `flag activate` accepting a
clearance (0093, #2022), goal check's outcomes (0094, #2023), the writer's
100K cumulative token budget (0088, #1988) and the provenance evidence
freshness needs (0089, #1989). Idea 0090 comes first; 0093 needs 0089.
Griller runs on the owner's machine or an agent host with the
`mattpocock-skills` plugin, where the
`/mattpocock:grill-with-docs`, `/mattpocock:to-spec` and
`/mattpocock:to-tickets` skills are installed; it chains every ticket to
ticket review.

| Role               | Model in the lab  | Cases |
| ------------------ | ----------------- | ----- |
| orchestrator       | claude-haiku-5-5  | 2     |
| griller            | claude-sonnet-5-5 | 5     |
| answerer           | claude-haiku-5-5  | 4     |
| reader             | claude-haiku-5-5  | 3     |
| advisor            | claude-sonnet-5-5 | 5     |
| ticket-review      | claude-haiku-5-5  | 2     |
| writer             | claude-haiku-5-5  | 4     |
| principles-review  | claude-sonnet-5-5 | 9     |
| evidence-freshness | claude-haiku-5-5  | 3     |
| release-gate       | claude-haiku-5-5  | 6     |
| goal-check         | claude-haiku-5-5  | 2     |

The lab ran each role in Pi with Opus scoring the visible pane; Answerer and
Advisor reached a separate read-only Reader through a `consult_reader` tool.
Those runs exercised each role's judgment on supplied facts, not Kore's real
tools, so a passing case here is not proof of behaviour under `session spawn`.

</details>
