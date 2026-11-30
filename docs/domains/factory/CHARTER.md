---
status: active
summary: The Factory delivery loop starts the delivery roles as agent sessions, has the writers work under a sandbox and a token of their own, merges a pull request only on the judge's principles verdict, and records each idea and its outcome as markdown. It claims its charter folder and no code, because the context map gives it no Code line.
last-verified: 2026-11-30
owns:
  [
    "docs/domains/factory/**",
  ]
---

# Factory delivery loop

The Factory delivery loop is the domain that moves a change from an idea to a
merged pull request through agent sessions. It starts the delivery roles from
their definitions, gives each writer a sandbox and a token of its own, has an
advisor decide what no rule decides, merges only on the judge's principles
verdict, and records each idea and its outcome. It also keeps the harness that
runs all of this: built from source, never committed.

Read [`AGENTS.md`](../../../AGENTS.md), then the [context map](../context-map.md),
then this charter, then this domain's [glossary](GLOSSARY.md) and
[capabilities](CAPABILITIES.md)
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

The domain's ADRs stay in `docs/decisions/` until #2445 moves them, so the links
below name their current paths.

## What it offers

Each offer that an accepted ADR decides is a capability in
[CAPABILITIES.md](CAPABILITIES.md), named by its id. Each offer below names the
ADR that decides it.

- **Roles run as agent sessions from their definitions.** The delivery loop has
  a fixed role set, each role an agent with a default model tier
  ([ADR 0117](../../decisions/0117-the-delivery-loop-s-role-set.md#decision);
  [ADR 0078](../../decisions/0078-agent-roles-run-as-herdr-panes.md#decision)).
  Sessions follow hc's model behind a terminals port
  ([ADR 0178](../../decisions/0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md#decision)).
  A session's token is made inside its own launch wrapper, from the identity
  store ([ADR 0179](../../decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md#decision)).
  Behind the factory-roles flag, each role starts from its own definition
  ([ADR 0198](../../decisions/0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md#decision)).
- **Writers run sandboxed, with a token of their own.** A writer pane runs under
  an OS sandbox that confines its writes to its worktree, with a writer token
  over HTTPS ([ADR 0095](../../decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision)).
  A writer acts as the owner, and the judge is an app
  ([ADR 0122](../../decisions/0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md#decision)).
  A writer's idea is read from its pull request and recorded on it
  ([ADR 0126](../../decisions/0126-a-writer-s-idea-is-read-from-its-pull-request-and-recorded-on-pr-linked.md#decision)),
  and its cost is read per merged change by the first launch's tier
  ([ADR 0125](../../decisions/0125-writer-cost-is-read-per-merged-change-by-the-first-launch-s-tier.md#decision)).
- **The advisor handoff.** A recommended decision goes to a read-only advisor,
  and a reserved one goes to the owner
  ([ADR 0120](../../decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md#decision)).
  The orchestrator is a tick that calls no model for a step a rule decides, and
  it asks the advisor when no rule picks the next step
  ([ADR 0121](../../decisions/0121-the-orchestrator-is-a-tick-with-judgment-panes.md#decision);
  [ADR 0186](../../decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md#decision)).
- **Merge on the principles verdict.** The merge tool merges a pull request only
  on the principles review verdict at its exact head
  ([ADR 0187](../../decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision)).
  The judge approves through its own tool before it merges
  ([ADR 0109](../../decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md#decision)).
- **The judge precheck.** The precheck treats named developer-tooling paths as no
  behaviour change
  ([ADR 0099](../../decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md#decision);
  [ADR 0102](../../decisions/0102-the-judge-precheck-treats-mise-toml-as-developer-tooling.md#decision);
  [ADR 0103](../../decisions/0103-the-judge-precheck-treats-the-kore-lint-config-as-developer-tooling.md#decision);
  [ADR 0105](../../decisions/0105-the-judge-precheck-treats-the-release-workflow-as-developer-tooling.md#decision);
  [ADR 0108](../../decisions/0108-the-judge-precheck-treats-the-ruleset-files-as-developer-tooling.md#decision);
  [ADR 0110](../../decisions/0110-the-judge-precheck-treats-the-pr-declaration-workflow-as-developer-tooling.md#decision);
  [ADR 0112](../../decisions/0112-the-judge-precheck-treats-the-live-workflow-as-developer-tooling.md#decision);
  [ADR 0129](../../decisions/0129-the-judge-precheck-treats-the-opt-in-footprint-and-ingress-measurement-helpers-as-developer-tooling.md#decision);
  [ADR 0196](../../decisions/0196-the-judge-precheck-treats-issue-forms-as-developer-tooling.md#decision);
  [ADR 0199](../../decisions/0199-the-judge-precheck-treats-the-codex-skills-links-as-developer-tooling.md#decision)).
  It accepts a contract once its expand step is proven
  ([ADR 0107](../../decisions/0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md#decision)).
- **Ideas and outcomes.** An idea is a markdown record in `docs/ideas/`, mirrored
  to an issue ([ADR 0079](../../decisions/0079-idea-and-outcome-records.md#decision)).
  Goal check decides its outcome from observed evidence
  ([ADR 0189](../../decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)).
  A retro proposal is filed as an idea by a tool
  ([ADR 0118](../../decisions/0118-retro-proposals-are-filed-as-ideas-by-a-tool.md#decision)),
  and each harness idea names one primary metric that only it moves
  ([ADR 0119](../../decisions/0119-each-harness-idea-is-measured-on-a-primary-metric-only-it-moves.md#decision)).
  A guardrail changes automatically and activates only with approval
  ([ADR 0080](../../decisions/0080-guardrails-change-freely-activate-with-approval.md#decision)).
- **The secret scan on added commits.** A pull request's secret scan reads only
  the commits that pull request adds
  ([ADR 0197](../../decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md#decision)).
- **The harness as a built package.** The harness is a TypeScript package
  bundled for skills ([ADR 0082](../../decisions/0082-harness-package-bundled-for-skills.md#decision)),
  and its bundle is built, never committed
  ([ADR 0092](../../decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md#decision)).
  The main ruleset stays active, and audit rules sync into a candidate ruleset
  ([ADR 0090](../../decisions/0090-the-main-ruleset-stays-active-and-audit-rules-sync-into-a-candidate-ruleset.md#decision)).
- **The main session waits through tools.** The main session waits and sends
  through harness tools, not through guard rules
  ([ADR 0123](../../decisions/0123-the-main-session-waits-and-sends-through-harness-tools-not-guards.md#decision)).

Not yet offered: a token budget for writers. Item #1988 asks for one, but no
accepted ADR decides a limit, so the offer waits for a decision (see open
questions).

## What it does not offer

- **Merging by any identity but the judge's.** A writer, a role and the owner do
  not merge a pull request. The owner's bypass of `main` goes away, and only the
  judge identity merges
  ([ADR 0091](../../decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md#decision);
  [ADR 0187](../../decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision)).
- **Writing an outcome or a ledger record by hand.** Eval history, operation
  journals and the stage ledger are append-only and are written only through
  their owning script
  ([AGENTS.md](../../../AGENTS.md#safety), Destruction requires consent, data
  destruction requires more). An outcome is recorded from observed evidence
  ([ADR 0079](../../decisions/0079-idea-and-outcome-records.md#decision);
  [ADR 0189](../../decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)).
- **Committing the harness bundle.** It is a build output
  ([ADR 0092](../../decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md#decision)).

## Next to other domains

- **Evidence and activation** owns what a verification outcome proves, the
  clearances and `flag activate`. This domain owns the idea's outcome record
  ([ADR 0079](../../decisions/0079-idea-and-outcome-records.md#decision)) and goal
  check ([ADR 0189](../../decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)),
  as [Evidence and activation](../evidence-activation/CHARTER.md) names them.
- **Change evidence** is platform-wide
  ([ADR 0195](../../decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md#decision)).
  It is neither this domain's nor Evidence and activation's.
- **Secrets** owns the rule that no secret value touches disk or git in
  plaintext ([AGENTS.md](../../../AGENTS.md#platform), Secrets never touch disk or
  git in plaintext). This domain owns the CI scan that checks commits
  ([ADR 0197](../../decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md#decision))
  and the guards that block a secret path, which [Secrets](../secrets/CHARTER.md)
  names as this domain's and which enforce its rule for agents.
- **Name serving** owns the hostname claims the judge precheck reads
  (`tools/harness/src/judge/hostname-claims*`), as its
  [charter](../name-serving/CHARTER.md) claims them.
- **Platform releases** owns the rollout tooling (`tools/harness/src/rollout/**`,
  as its `owns:` names it). The judge precheck classes the release workflow as
  developer tooling
  ([ADR 0105](../../decisions/0105-the-judge-precheck-treats-the-release-workflow-as-developer-tooling.md#decision)),
  and Platform releases names the signer guard's per-job gate as this domain's
  ([Platform releases](../platform-releases/CHARTER.md)).
- **App release** owns the bump. The merge tool and the `kore-judge` identity a
  bump merges through are this domain's
  ([ADR 0187](../../decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision);
  [App release](../app-release/CHARTER.md)).
- **Local environment** owns the host lease and the local profile.
  `session spawn`, which refuses a new writer while the host lease is held
  ([ADR 0094](../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)),
  is this domain's as [Local environment](../local-environment/CHARTER.md) names it.
- **Host and node** provisions the agents VM the panes run on. The harness's host
  load, pressure and lease modules are this domain's as
  [Host and node](../host-node/CHARTER.md) names them.
- **Data protection** owns the backup and restore rules. The step that copies the
  stage ledger runs on kore-agents as this domain's
  ([Data protection](../data-protection/CHARTER.md), #1664).
- **Kore CLI** owns the `kore` command table and its output. The harness is a
  separate tool, and which of its files this domain claims is open (see open
  questions).

## Invariants

- **A role starts as an agent session from its definition.** A role terminal
  starts as hc from its definition, with the environment that names its sender
  ([AGENTS.md](../../../AGENTS.md#platform), Role terminals start as hc terminals;
  [ADR 0078](../../decisions/0078-agent-roles-run-as-herdr-panes.md#decision)).
- **Only the judge's identity merges.** Writers and the judge have separate
  identities, each with only what its role needs
  ([ADR 0091](../../decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md#decision)).
- **A merge follows the principles verdict at the head it judged.**
  ([ADR 0187](../../decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision)).
- **A writer's token is made inside its launch wrapper, and a writer runs
  sandboxed.** ([ADR 0179](../../decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md#decision);
  [ADR 0095](../../decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision)).
- **An advisor's decision grants no permission.** The asking pane's guards and
  consent gates still apply ([ADR 0120](../../decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md#decision)).
- **An outcome comes from observed evidence and is written by its owning
  script.** ([ADR 0189](../../decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision);
  [AGENTS.md](../../../AGENTS.md#safety), append-only records).
- **Each harness idea names one primary metric that only it moves.**
  ([ADR 0119](../../decisions/0119-each-harness-idea-is-measured-on-a-primary-metric-only-it-moves.md#decision)).
- **A guardrail activates only with approval.**
  ([ADR 0080](../../decisions/0080-guardrails-change-freely-activate-with-approval.md#decision)).
- **The orchestrator calls no model for a step a rule decides.**
  ([ADR 0121](../../decisions/0121-the-orchestrator-is-a-tick-with-judgment-panes.md#decision);
  [ADR 0186](../../decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md#decision)).
- **The harness bundle is built, never committed.**
  ([ADR 0092](../../decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md#decision)).
- **Every agent message names its sender.** A GitHub comment that a harness
  command writes starts with a sender line
  ([AGENTS.md](../../../AGENTS.md#safety), Every agent message names its sender).
- **Developer tooling is no behaviour change for the judge.**
  ([ADR 0099](../../decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md#decision)).
- **The secret scan reads only the commits a pull request adds.**
  ([ADR 0197](../../decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md#decision);
  [AGENTS.md](../../../AGENTS.md#platform), Secrets never touch disk or git in
  plaintext).
- **The main session sends through harness tools, not guard rules.**
  ([ADR 0123](../../decisions/0123-the-main-session-waits-and-sends-through-harness-tools-not-guards.md#decision)).

## Owned code

The context map gives this domain no Code line. Its Code lines name only the
dormant domains' code, so this charter claims no code. Its `owns:` is its own
charter folder, `docs/domains/factory/**`, which no other charter claims, so the
ownership check finds no overlap.

Every harness, hook, role and skill path that this domain's ADRs and the other
charters name as its is unclaimed. The open questions list them. A claim begins
once the map gives the domain a Code line.

## Capability requests

The map records that Factory delivery loop files no requests yet
([context map](../context-map.md#who-asks-whom)). This charter files none.

## Decisions

This domain's ADRs, all homed here in
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml) and
`accepted`:
[ADR 0078](../../decisions/0078-agent-roles-run-as-herdr-panes.md),
[ADR 0079](../../decisions/0079-idea-and-outcome-records.md),
[ADR 0080](../../decisions/0080-guardrails-change-freely-activate-with-approval.md),
[ADR 0082](../../decisions/0082-harness-package-bundled-for-skills.md),
[ADR 0090](../../decisions/0090-the-main-ruleset-stays-active-and-audit-rules-sync-into-a-candidate-ruleset.md),
[ADR 0091](../../decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md),
[ADR 0092](../../decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md),
[ADR 0095](../../decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md),
[ADR 0099](../../decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md),
[ADR 0100](../../decisions/0100-writers-may-edit-hook-test-files-while-the-hooks-stay-protected.md),
[ADR 0101](../../decisions/0101-harness-developer-tools-may-make-deterministic-steps-tools-the-freeze-covers-guards.md),
[ADR 0102](../../decisions/0102-the-judge-precheck-treats-mise-toml-as-developer-tooling.md),
[ADR 0103](../../decisions/0103-the-judge-precheck-treats-the-kore-lint-config-as-developer-tooling.md),
[ADR 0105](../../decisions/0105-the-judge-precheck-treats-the-release-workflow-as-developer-tooling.md),
[ADR 0107](../../decisions/0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md),
[ADR 0108](../../decisions/0108-the-judge-precheck-treats-the-ruleset-files-as-developer-tooling.md),
[ADR 0109](../../decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md),
[ADR 0110](../../decisions/0110-the-judge-precheck-treats-the-pr-declaration-workflow-as-developer-tooling.md),
[ADR 0112](../../decisions/0112-the-judge-precheck-treats-the-live-workflow-as-developer-tooling.md),
[ADR 0117](../../decisions/0117-the-delivery-loop-s-role-set.md),
[ADR 0118](../../decisions/0118-retro-proposals-are-filed-as-ideas-by-a-tool.md),
[ADR 0119](../../decisions/0119-each-harness-idea-is-measured-on-a-primary-metric-only-it-moves.md),
[ADR 0120](../../decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md),
[ADR 0121](../../decisions/0121-the-orchestrator-is-a-tick-with-judgment-panes.md),
[ADR 0122](../../decisions/0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md),
[ADR 0123](../../decisions/0123-the-main-session-waits-and-sends-through-harness-tools-not-guards.md),
[ADR 0124](../../decisions/0124-the-main-session-figures-are-recorded-behind-a-flag-for-the-repository-s-own-scans.md),
[ADR 0125](../../decisions/0125-writer-cost-is-read-per-merged-change-by-the-first-launch-s-tier.md),
[ADR 0126](../../decisions/0126-a-writer-s-idea-is-read-from-its-pull-request-and-recorded-on-pr-linked.md),
[ADR 0129](../../decisions/0129-the-judge-precheck-treats-the-opt-in-footprint-and-ingress-measurement-helpers-as-developer-tooling.md),
[ADR 0178](../../decisions/0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md),
[ADR 0179](../../decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md),
[ADR 0186](../../decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md),
[ADR 0187](../../decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md),
[ADR 0189](../../decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md),
[ADR 0196](../../decisions/0196-the-judge-precheck-treats-issue-forms-as-developer-tooling.md),
[ADR 0197](../../decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md),
[ADR 0198](../../decisions/0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md),
and [ADR 0199](../../decisions/0199-the-judge-precheck-treats-the-codex-skills-links-as-developer-tooling.md).

Not relied on: [ADR 0096](../../decisions/0096-role-tokens-reach-panes-through-a-fifo-handoff.md)
is superseded by ADR 0179, and [ADR 0130](../../decisions/0130-the-judge-precheck-also-counts-the-golden-path-load-helpers-and-the-ingress-measurement-as-developer-tooling.md)
is `proposed`.

It also leans on [ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)
(platform-wide), [ADR 0195](../../decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)
(platform), and [ADR 0190](../../decisions/0190-lanes-are-products-built-from-capabilities.md)
(platform), for the product lanes the glossary will name.

## Open questions

For #2573 unless a question says otherwise.

1. **The map has no Code line for this domain.** The context map's Code lines
   cover only the dormant domains. So this charter claims no code, and the
   candidate paths below stay unclaimed until the owner or #2573 gives the
   domain a Code line. The candidates: `tools/harness/src/outcome/**` and
   `tools/harness/src/cli/outcome-*`, which
   [Evidence and activation](../evidence-activation/CHARTER.md) names as this
   domain's but does not claim; `tools/harness/src/judge/**`, excluding
   Name serving's `hostname-claims*` and its spec; `tools/harness/src/hook/`
   (the guards, including `guard-secrets*`); `tools/harness/src/terminal/`
   (ADR 0178); `session spawn`, the host load, pressure and lease modules, and
   the stage-ledger copy step, each as the charter that names it puts them;
   `.claude/agents/**`, `.claude/factory/**` and `.claude/hooks/**`; and
   `skills/**`. Platform releases already claims `tools/harness/src/rollout/**`
   and `tools/harness/src/ledger/schema-rollout*`, so a ledger glob must leave
   those out.
2. **Where role definitions live.** ADR 0078 and AGENTS.md put them in
   `.claude/agents/`. ADR 0198 keeps the factory-roles definitions in
   `.claude/factory/` behind its flag, and Evidence and activation names
   `.claude/factory/` for the release gate and freshness roles. The owner
   settles which path is the record once the flag is on.
3. **Guard items against the containment rule.** ADR 0091 says containment comes
   from identities and a sandbox, not role guards. Items #2100, #2101 and #2105
   ask for role guards, and #2019 (closed) was titled "with their own guards".
   Whether those items fit the rule is undecided here. Any refusal of them goes
   to the batched owner brief #2306, not into this charter.
4. **A writer budget.** Item #1988 asks for a 100K cumulative token budget for
   writers. ADR 0095 covers the writer's token, not a budget, so no accepted ADR
   decides a limit. This needs a decision before the domain offers it.
5. **Goal check is missing from the map's row.** #2023 is goal check
   ([ADR 0189](../../decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)).
   [Evidence and activation](../evidence-activation/CHARTER.md) says it is this
   domain's and labelled `product-factory`, but the products table lists it in
   Evidence and activation's row, and this domain's row does not list it.
6. **Unowned files.** `docs/ideas/**` holds the idea records
   (ADR 0079), and `docs/agents/**` holds the lanes notes. Neither is in any
   charter's `owns:`. The PR secret-scan and declaration workflows under
   `.github/workflows/` are not named in any charter either.
7. **Homonyms.** "Judge" is an identity (`kore-judge`), an app (ADR 0122) and a
   role, and `tools/harness/src/judge/` is the precheck. "Guard" is a hook that
   enforces an AGENTS.md rule and a role guard that ADR 0091 does not count as
   containment. "Session" is an hc session and `session spawn`. "Ledger" is the
   stage ledger here and the rollout schema ledger in Platform releases. "Lane" is
   ADR 0190's product lane, which is platform-homed. "Candidate" and "outcome" are
   already on the context map's list of terms with two meanings.
8. **For #2306, not decided here.** A refusal of role guards, if the owner wants
   one, drops #2100, #2101 and #2105, so it goes to the batched brief, not into a
   refusal in this charter (question 3).

Challenger sign-off: pending.
