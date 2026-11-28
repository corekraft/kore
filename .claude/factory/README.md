# Factory agent definitions (dark)

Behavioural definitions for the eleven roles of the expectations-first software
factory, graduated from the herdr lab where every case passed in three
consecutive runs. Each role has an `agent.md` (its job) and an
`expectations.md` (the lab cases it passed, unchanged during tuning).

These files are **not live**. `session spawn` reads only `.claude/agents/`, so
nothing here can be started as a role, and no existing role changes. Wiring a
role in is a separate change that must:

- merge its job into the live definition, keeping that definition's harness
  commands (for example `decision make`, `pr open`, `review post`), or add a
  new definition with front matter;
- give a new role a guard group in `tools/harness/src/hook/guard-roles.ts` and
  its bypass-corpus cases before it can be spawned;
- turn on the flag its ADR names: `factory-orchestrator` (ADR 0185),
  `factory-merge` (ADR 0186), the release gate's clearance in
  `flag activate` (ADR 0187); goal check records outcomes (ADR 0188).

Open work is tracked as ideas: the roles under `session spawn` (idea 0089,
#2019), the orchestrator's handoff to the advisor (0090, #2020), the merge on
the principles review verdict (0091, #2021), `flag activate` accepting a
clearance (0092, #2022), goal check's outcomes (0093, #2023), the writer's
100K cumulative token budget (0087, #1988) and the provenance evidence
freshness needs (0088, #1989). Idea 0089 comes first; 0092 needs 0088.
Griller runs only on the owner's machine, where the
`/mattpocock:grill-with-docs`, `/mattpocock:to-spec` and
`/mattpocock:to-tickets` skills are installed; it chains every ticket to
ticket review.

| Role | Model in the lab | Cases |
| --- | --- | --- |
| orchestrator | claude-haiku-5-5 | 2 |
| griller | claude-sonnet-5-5 | 5 |
| answerer | claude-haiku-5-5 | 4 |
| reader | claude-haiku-5-5 | 3 |
| advisor | claude-sonnet-5-5 | 5 |
| ticket-review | claude-haiku-5-5 | 2 |
| writer | claude-haiku-5-5 | 4 |
| principles-review | claude-sonnet-5-5 | 9 |
| evidence-freshness | claude-haiku-5-5 | 3 |
| release-gate | claude-haiku-5-5 | 6 |
| goal-check | claude-haiku-5-5 | 2 |

The lab ran each role in Pi with Opus scoring the visible pane; Answerer and
Advisor reached a separate read-only Reader through a `consult_reader` tool.
Those runs exercised each role's judgment on supplied facts, not Kore's real
tools, so a passing case here is not proof of behaviour under `session spawn`.
