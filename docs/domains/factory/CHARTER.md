---
status: active
summary: The Factory delivery loop starts the delivery roles as agent sessions, has the writers work under a sandbox and a token of their own, merges a pull request only on the judge's principles verdict, and records each idea and its outcome as markdown. It claims its charter folder, the harness source its globs leave to it, the role, hook and skill definitions, and the idea records.
last-verified: 2026-11-30
owns:
  [
    "docs/domains/factory/**",
    ".claude/agents/**",
    ".claude/factory/**",
    ".claude/hooks/**",
    "skills/**",
    "docs/ideas/**",
    "tools/harness/src/main*",
    "tools/harness/src/mock-reset*",
    "tools/harness/src/adr/**",
    "tools/harness/src/approve/**",
    "tools/harness/src/capability/**",
    "tools/harness/src/decision/**",
    "tools/harness/src/evaluate/**",
    "tools/harness/src/evidence/**",
    "tools/harness/src/flow/**",
    "tools/harness/src/goal/**",
    "tools/harness/src/guardrail/**",
    "tools/harness/src/heavy/**",
    "tools/harness/src/help/**",
    "tools/harness/src/hook/**",
    "tools/harness/src/idea/**",
    "tools/harness/src/kb/**",
    "tools/harness/src/lanes/**",
    "tools/harness/src/orchestrator/**",
    "tools/harness/src/outcome/**",
    "tools/harness/src/plan/**",
    "tools/harness/src/products/**",
    "tools/harness/src/queue/**",
    "tools/harness/src/retro/**",
    "tools/harness/src/revert/**",
    "tools/harness/src/ruleset/**",
    "tools/harness/src/runtime/**",
    "tools/harness/src/sender/**",
    "tools/harness/src/session/**",
    "tools/harness/src/skill/**",
    "tools/harness/src/terminal/**",
    "tools/harness/src/testing/[!f]*",
    "tools/harness/src/testing/filesystem*",
    "tools/harness/src/testing/flow*",
    "tools/harness/src/cli/[!fp]*",
    "tools/harness/src/cli/flow*",
    "tools/harness/src/cli/plan*",
    "tools/harness/src/cli/poll*",
    "tools/harness/src/cli/posting*",
    "tools/harness/src/cli/pr-*",
    "tools/harness/src/cli/products*",
    "tools/harness/src/judge/author-check*",
    "tools/harness/src/judge/cast-audit*",
    "tools/harness/src/judge/checklist*",
    "tools/harness/src/judge/checks*",
    "tools/harness/src/judge/closing-audit*",
    "tools/harness/src/judge/code-lines*",
    "tools/harness/src/judge/declaration*",
    "tools/harness/src/judge/diff*",
    "tools/harness/src/judge/errors*",
    "tools/harness/src/judge/expand-*",
    "tools/harness/src/judge/file-length*",
    "tools/harness/src/judge/freshness*",
    "tools/harness/src/judge/guardrail-changes*",
    "tools/harness/src/judge/hints*",
    "tools/harness/src/judge/index*",
    "tools/harness/src/judge/manifest-source*",
    "tools/harness/src/judge/parse-*",
    "tools/harness/src/judge/pr-body*",
    "tools/harness/src/judge/precheck-audit*",
    "tools/harness/src/judge/precheck-summary*",
    "tools/harness/src/judge/precheck-support*",
    "tools/harness/src/judge/precheck.*",
    "tools/harness/src/judge/reviewers*",
    "tools/harness/src/judge/review-*",
    "tools/harness/src/judge/send-back*",
    "tools/harness/src/judge/tooling*",
    "tools/harness/src/judge/verdict*",
    "tools/harness/src/ledger/background*",
    "tools/harness/src/ledger/decision-reply*",
    "tools/harness/src/ledger/github-*",
    "tools/harness/src/ledger/idea-state*",
    "tools/harness/src/ledger/index*",
    "tools/harness/src/ledger/ledger*",
    "tools/harness/src/ledger/open-question*",
    "tools/harness/src/ledger/poll-*",
    "tools/harness/src/ledger/schema.*",
    "tools/harness/src/ledger/schema-[!r]*",
    "tools/harness/src/ledger/schema-ready*",
    "tools/harness/src/ledger/schema-result*",
    "tools/harness/src/ledger/schema-retro-filing*",
    "tools/harness/src/ledger/schema-review*",
    "tools/harness/src/ledger/schema-revert*",
    "tools/harness/src/ledger/stage-ledger-copy*",
    "tools/harness/src/ledger/terminal-*",
    "tools/harness/package.json",
    "tools/harness/tsconfig.json",
    "tools/harness/build.mjs",
    "tools/harness/vitest.config.ts",
    "tools/harness/vitest.integration.config.ts",
    "tools/harness/.npmrc",
    "tools/harness/.oxlintrc.json",
    "tools/harness/.prettierrc.json",
    "tools/harness/osv-scanner.toml",
    "tools/harness/scripts/**",
    "tools/harness/tests/**",
    "tools/harness/wizards/identities.sh",
    "tools/harness/integration/adr/**",
    "tools/harness/integration/briefs/**",
    "tools/harness/integration/cli/**",
    "tools/harness/integration/docs/**",
    "tools/harness/integration/evidence/**",
    "tools/harness/integration/fixtures/**",
    "tools/harness/integration/guardrail/**",
    "tools/harness/integration/help/**",
    "tools/harness/integration/hook/**",
    "tools/harness/integration/idea/**",
    "tools/harness/integration/judge/**",
    "tools/harness/integration/kb/**",
    "tools/harness/integration/ledger/**",
    "tools/harness/integration/outcome/**",
    "tools/harness/integration/plan/**",
    "tools/harness/integration/ruleset/**",
    "tools/harness/integration/runtime/**",
    "tools/harness/integration/session/**",
    "tools/harness/integration/terminal/**",
    "tools/harness/integration/flow-*.spec.ts",
    "tools/harness/integration/*bundle*.spec.ts",
    "tools/harness/integration/*round-trip.spec.ts",
    "tools/harness/integration/decision-inbox*",
    "tools/harness/integration/identities-wizard*",
    "tools/harness/integration/orchestrate-tick-idea*",
    "tools/harness/integration/build-atomic.spec.ts",
    "tools/harness/integration/guard-role-protected-links.ts",
    "tools/harness/integration/integration-tier.spec.ts",
    "tools/harness/integration/integration-path-filter.spec.ts",
    "tools/harness/integration/live-workflow.spec.ts",
    "tools/harness/integration/release-gate.spec.ts",
    "tools/harness/integration/role-tokens-local.spec.ts",
    "tools/harness/integration/root.spec.ts",
    "tools/harness/integration/session-exec-claude.spec.ts",
    "tools/harness/integration/skill-audit.spec.ts",
    "tools/harness/integration/test-lock-env.spec.ts",
    "tools/harness/integration/writer-sandbox.spec.ts",
  ]
---

# Factory delivery loop

The Factory delivery loop is the domain that moves a change from an idea to a
merged pull request through agent sessions. It starts the delivery roles from
their definitions, gives each writer a sandbox and a token of its own, has an
advisor decide what no rule decides, merges only on the judge's principles
verdict, and records each idea and its outcome. It also keeps the harness that
runs all of this: its source under `tools/harness/src/` (the parts its `owns:`
leaves to it), the role, hook and skill definitions, and the idea records. The
harness is built from source, never committed.

Read [`AGENTS.md`](../../../AGENTS.md), then the [context map](../context-map.md),
then this charter, then this domain's [glossary](GLOSSARY.md) and
[capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

The domain's ADRs stay in `docs/decisions/` until #2445 moves them, so the links
below name their current paths.

## What it offers

Each offer that an accepted ADR decides is a capability in
[CAPABILITIES.md](CAPABILITIES.md), named by its id. Each offer below names the
ADR that decides it.

- **Roles run as agent sessions from their definitions.** The delivery loop has
  a fixed role set, each role an agent with a default model tier
  ([The delivery loop's role set](decisions/0117-the-delivery-loop-s-role-set.md#decision);
  [Agent roles run as Herdr panes from agent definitions](decisions/0078-agent-roles-run-as-herdr-panes.md#decision)).
  Sessions follow hc's model behind a terminals port
  ([Agent sessions follow hc's model behind a Terminals port](decisions/0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md#decision)).
  A session's token is made inside its own launch wrapper, from the identity
  store ([A session's token is made inside its launch wrapper from the identity store](decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md#decision)).
  Every role's definition is in `.claude/agents/`. #2669 deleted the dark
  `.claude/factory/<role>/agent.md` copies, and `.claude/factory/` keeps only
  the lab expectations. So the role path is settled under
  [Factory roles start from their own definitions behind a flag](decisions/0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md#decision).
  The `factory-roles` flag's retirement is named under Evidence and activation
  below.
- **Writers run sandboxed, with a token of their own.** A writer pane runs under
  an OS sandbox that confines its writes to its worktree, with a writer token
  over HTTPS ([Writer panes run under macOS sandbox-exec with a writer token over HTTPS](decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision)).
  A writer acts as the owner, and the judge is an app
  ([Writer panes act as the owner and the judge is an App](decisions/0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md#decision)).
  A writer's idea is read from its pull request and recorded on it
  ([A writer's idea is read from its pull request and recorded on pr.linked](decisions/0126-a-writer-s-idea-is-read-from-its-pull-request-and-recorded-on-pr-linked.md#decision)),
  and its cost is read per merged change by the first launch's tier
  ([Writer cost is read per merged change by the first launch's tier](decisions/0125-writer-cost-is-read-per-merged-change-by-the-first-launch-s-tier.md#decision)).
- **The advisor handoff.** A recommended decision goes to a read-only advisor,
  and a reserved one goes to the owner
  ([Recommended decisions go to an advisor, reserved decisions to the owner](decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md#decision)).
  The orchestrator is a tick that calls no model for a step a rule decides, and
  it asks the advisor when no rule picks the next step
  ([The Orchestrator is a tick with judgment panes](decisions/0121-the-orchestrator-is-a-tick-with-judgment-panes.md#decision);
  [The orchestrator asks the advisor when no rule picks the next step](decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md#decision)).
- **Merge on the principles verdict.** The merge tool merges a pull request only
  on the principles review verdict at its exact head
  ([A deterministic merge tool merges on the principles review verdict](decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision)).
  The judge approves through its own tool before it merges
  ([The judge approves a pull request through its own tool before it merges](decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md#decision)).
- **The judge precheck.** The precheck treats named developer-tooling paths as no
  behaviour change
  ([The judge precheck treats developer tooling as no behaviour change](decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md#decision);
  [The judge precheck treats .mise.toml as developer tooling](decisions/0102-the-judge-precheck-treats-mise-toml-as-developer-tooling.md#decision);
  [The judge precheck treats the kore lint config as developer tooling](decisions/0103-the-judge-precheck-treats-the-kore-lint-config-as-developer-tooling.md#decision);
  [The judge precheck treats the release workflow as developer tooling](decisions/0105-the-judge-precheck-treats-the-release-workflow-as-developer-tooling.md#decision);
  [The judge precheck treats the ruleset files as developer tooling](decisions/0108-the-judge-precheck-treats-the-ruleset-files-as-developer-tooling.md#decision);
  [The judge precheck treats the PR declaration workflow as developer tooling](decisions/0110-the-judge-precheck-treats-the-pr-declaration-workflow-as-developer-tooling.md#decision);
  [The judge precheck treats the live workflow as developer tooling](decisions/0112-the-judge-precheck-treats-the-live-workflow-as-developer-tooling.md#decision);
  [The judge precheck treats the opt-in footprint and ingress measurement helpers as developer tooling](decisions/0129-the-judge-precheck-treats-the-opt-in-footprint-and-ingress-measurement-helpers-as-developer-tooling.md#decision);
  [The judge precheck treats issue forms as developer tooling](decisions/0196-the-judge-precheck-treats-issue-forms-as-developer-tooling.md#decision);
  [The judge precheck treats the .codex/skills links as developer tooling](decisions/0199-the-judge-precheck-treats-the-codex-skills-links-as-developer-tooling.md#decision)).
  It accepts a contract once its expand step is proven
  ([The judge precheck accepts a contract once its expand step is proven](decisions/0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md#decision)).
- **Ideas and outcomes.** An idea is a markdown record in `docs/ideas/`, mirrored
  to an issue ([Ideas and outcomes are markdown records mirrored to issues](decisions/0079-idea-and-outcome-records.md#decision)).
  Goal check decides its outcome from observed evidence
  ([Goal check decides an idea's outcome from observed evidence](decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)).
  A retro proposal is filed as an idea by a tool
  ([Retro proposals are filed as ideas by a tool](decisions/0118-retro-proposals-are-filed-as-ideas-by-a-tool.md#decision)),
  and each harness idea names one primary metric that only it moves
  ([Each harness idea is measured on a primary metric only it moves](decisions/0119-each-harness-idea-is-measured-on-a-primary-metric-only-it-moves.md#decision)).
  A guardrail changes automatically and activates only with approval
  ([Guardrails change automatically and activate with approval](decisions/0080-guardrails-change-freely-activate-with-approval.md#decision)).
- **The secret scan on added commits.** A pull request's secret scan reads only
  the commits that pull request adds
  ([A pull request's secret scan reads only the commits it adds](decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md#decision)).
- **The harness as a built package.** The harness is a TypeScript package
  bundled for skills ([Harness tools are a TypeScript package bundled for skills](decisions/0082-harness-package-bundled-for-skills.md#decision)),
  and its bundle is built, never committed
  ([The harness bundle is a build output, not a committed file](decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md#decision)).
  The main ruleset stays active, and audit rules sync into a candidate ruleset
  ([The main ruleset stays active and audit rules sync into a candidate ruleset](decisions/0090-the-main-ruleset-stays-active-and-audit-rules-sync-into-a-candidate-ruleset.md#decision)).
- **The main session waits through tools.** The main session waits and sends
  through harness tools, not through guard rules
  ([The main session waits and sends through harness tools, not guards](decisions/0123-the-main-session-waits-and-sends-through-harness-tools-not-guards.md#decision)).

Not yet offered: a token budget for writers. Item #1988 asks for one, but no
accepted ADR decides a limit, so the offer waits for a decision (see open
questions).

## What it does not offer

- **Merging by any identity but the judge's.** A writer, a role and the owner do
  not merge a pull request. The owner's bypass of `main` goes away, and only the
  judge identity merges
  ([Containment comes from identities and a sandbox, not role guards](decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md#decision);
  [A deterministic merge tool merges on the principles review verdict](decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision)).
- **Writing an outcome or a ledger record by hand.** Eval history and the stage
  ledger are append-only and are written only through their owning script. The
  one exception is `ledger archive` and `ledger restore`, which move archived
  tool events
  ([The stage ledger archives tool events reversibly, behind an owner command](decisions/0221-the-stage-ledger-archives-tool-events-reversibly-behind-an-owner-command.md)).
  _Audited: `append-only`._ An outcome is recorded from observed evidence
  ([Ideas and outcomes are markdown records mirrored to issues](decisions/0079-idea-and-outcome-records.md#decision);
  [Goal check decides an idea's outcome from observed evidence](decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)).
- **Committing the harness bundle.** It is a build output
  ([The harness bundle is a build output, not a committed file](decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md#decision)).

## Next to other domains

- **Evidence and activation** owns what a verification outcome proves, the
  clearances, `flag activate`, and the retirement of the `factory-roles` flag
  that #2669 left behind
  ([Factory roles start from their own definitions behind a flag](decisions/0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md#decision)).
  This domain owns the idea's outcome record
  ([Ideas and outcomes are markdown records mirrored to issues](decisions/0079-idea-and-outcome-records.md#decision)) and goal
  check ([Goal check decides an idea's outcome from observed evidence](decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)),
  as [Evidence and activation](../evidence-activation/CHARTER.md) names them.
- **Change evidence** is platform-wide
  ([Every pull request carries evidence tied to its head commit](../../decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md#decision)).
  It is neither this domain's nor Evidence and activation's.
- **Secrets** owns the rule that each secret value lives only in the secrets
  store ([Platform principles](../../principles/platform/README.md), Secrets live only in the secrets store). This domain owns the CI scan that checks commits
  ([A pull request's secret scan reads only the commits it adds](decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md#decision))
  and the guards that block a secret path, which [Secrets](../secrets/CHARTER.md)
  names as this domain's and which enforce its rule for agents.
- **Name serving** owns the hostname claims the judge precheck reads
  (`tools/harness/src/judge/hostname-claims*`), as its
  [charter](../name-serving/CHARTER.md) claims them.
- **Platform releases** owns the rollout tooling (`tools/harness/src/rollout/**`,
  as its `owns:` names it). The judge precheck classes the release workflow as
  developer tooling
  ([The judge precheck treats the release workflow as developer tooling](decisions/0105-the-judge-precheck-treats-the-release-workflow-as-developer-tooling.md#decision)),
  and Platform releases names the signer guard's per-job gate as this domain's
  ([Platform releases](../platform-releases/CHARTER.md)).
- **App release** owns the bump. The merge tool and the `kore-judge` identity a
  bump merges through are this domain's
  ([A deterministic merge tool merges on the principles review verdict](decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision);
  [App release](../app-release/CHARTER.md)).
- **Local environment** owns the host lease and the local profile.
  `session spawn`, which refuses a new writer while the host lease is held
  ([Worktrees sharing a cluster share its locks, tags and forward](../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)),
  is this domain's as [Local environment](../local-environment/CHARTER.md) names it.
- **Host and node** provisions the agents VM the panes run on. The harness's host
  load, pressure and lease modules are this domain's as
  [Host and node](../host-node/CHARTER.md) names them.
- **Data protection** owns the backup and restore rules. The step that copies the
  stage ledger runs on kore-agents as this domain's
  ([Data protection](../data-protection/CHARTER.md), #1664).
- **Kore CLI** owns the `kore` command table and its output, and the operation
  journals, which are append-only and written only through their owning script. The harness is a separate tool; this domain claims
  its source except the paths the charters above name (see Owned code).

## Invariants

- **A role starts as an agent session from its definition.** A role starts
  through `session spawn`, with the environment that names its sender
  ([Agent sessions follow hc's model behind a Terminals port](decisions/0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md#decision)).
- **Only the judge's identity merges.** Writers and the judge have separate
  identities, each with only what its role needs
  ([Containment comes from identities and a sandbox, not role guards](decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md#decision)).
- **A merge follows the principles verdict at the head it judged.**
  ([A deterministic merge tool merges on the principles review verdict](decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision)).
- **A writer's token is made inside its launch wrapper, and a writer runs
  sandboxed.** ([A session's token is made inside its launch wrapper from the identity store](decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md#decision);
  [Writer panes run under macOS sandbox-exec with a writer token over HTTPS](decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision)).
- **An advisor's decision grants no permission.** The asking pane's guards and
  consent gates still apply ([Recommended decisions go to an advisor, reserved decisions to the owner](decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md#decision)).
- **An outcome comes from observed evidence and is written by its owning
  script.** ([Goal check decides an idea's outcome from observed evidence](decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision);
  [AGENTS.md](../../principles/safety/README.md), append-only records).
- **Each harness idea names one primary metric that only it moves.**
  ([Each harness idea is measured on a primary metric only it moves](decisions/0119-each-harness-idea-is-measured-on-a-primary-metric-only-it-moves.md#decision)).
- **A guardrail activates only with approval.**
  ([Guardrails change automatically and activate with approval](decisions/0080-guardrails-change-freely-activate-with-approval.md#decision)).
- **The orchestrator calls no model for a step a rule decides.**
  ([The Orchestrator is a tick with judgment panes](decisions/0121-the-orchestrator-is-a-tick-with-judgment-panes.md#decision);
  [The orchestrator asks the advisor when no rule picks the next step](decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md#decision)).
- **The harness bundle is built, never committed.**
  ([The harness bundle is a build output, not a committed file](decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md#decision)).
- **Tools hold the code rules of the harness.** The compiler runs in strict
  mode. Lint refuses `any`, and refuses an import that goes past the `index.ts`
  of another code domain. The judge reports a type cast. The commit hook
  formats the code, refuses a comment, and refuses a message that is not a
  Conventional Commit.
- **Every agent message names its sender.** A message between sessions carries
  hc's tag, `<hc from="<terminal> <name>">`, which hc adds. A GitHub text that a
  harness command writes starts with a `sender: <role> <session> (<command>)`
  line, which the command takes from the spawn environment. A message with
  neither is the owner's. A tag or a sender line is never an approval
  ([Agent sessions follow hc's model behind a Terminals port](decisions/0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md#decision)).
- **A session closes only the terminals it started.** It closes each one after
  it records the report. The scheduled reboot window is the one exception
  ([The scheduled reboot window stops other sessions' terminals after a notice and a grace period](decisions/0234-the-scheduled-reboot-window-stops-other-sessions-terminals-after-a-notice-and-a-grace-period.md#decision)).
- **Developer tooling is no behaviour change for the judge.**
  ([The judge precheck treats developer tooling as no behaviour change](decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md#decision)).
- **The secret scan reads only the commits a pull request adds.**
  ([A pull request's secret scan reads only the commits it adds](decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md#decision)).
- **The main session sends through harness tools, not guard rules.**
  ([The main session waits and sends through harness tools, not guards](decisions/0123-the-main-session-waits-and-sends-through-harness-tools-not-guards.md#decision)).

## Owned code

The context map's Code lines are a starting point, not the claim: the `owns:`
globs above are the claim ([Dormant domains](../dormant-domains.md)).
This domain claims:

- its charter folder, `docs/domains/factory/**`;
- the role, hook and skill definitions: `.claude/agents/**`,
  `.claude/factory/**` (now only the lab expectations and its README),
  `.claude/hooks/**` and `skills/**`;
- the idea records, `docs/ideas/**`
  ([Ideas and outcomes are markdown records mirrored to issues](decisions/0079-idea-and-outcome-records.md#decision));
- the harness source, `tools/harness/src/**`, except the paths the three
  charters below claim.

The matcher has no exclusion syntax, so the harness source is claimed by a
narrower glob for each family, and the globs leave out what another charter
claims:

- [Evidence and activation](../evidence-activation/CHARTER.md) claims
  `src/flag/**`, `src/proof/**`, `src/cli/flag-*`, `src/cli/proof-*` and
  `src/testing/flag-support.ts`.
- [Name serving](../name-serving/CHARTER.md) claims
  `src/judge/hostname-claims*` and `src/judge/precheck-hostnames.spec.ts`.
- [Platform releases](../platform-releases/CHARTER.md) claims `src/rollout/**`,
  `src/cli/platform-*` and `src/ledger/schema-rollout*`.

The ownership check (#2279) reports the split of `src/judge/`, `src/cli/`,
`src/ledger/` and `src/testing/` between these charters as a code-domain
warning, not a failure. The rest of `tools/harness/`, outside `src/`, is
claimed by no charter, except the few integration specs and the wizard that
[Name serving](../name-serving/CHARTER.md),
[Names and certificates](../names-certificates/CHARTER.md) and
[Evidence and activation](../evidence-activation/CHARTER.md) claim (see open
questions). This domain has no contract tests folder yet, so it claims none
under `tools/*/integration/contracts/`.

## Capability requests

The map records that Factory delivery loop files no requests yet
([context map](../context-map.md#who-asks-whom)). This charter files none.

## Decisions

This domain's ADRs, all homed here in
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml) and
`accepted`:
[Agent roles run as Herdr panes from agent definitions](decisions/0078-agent-roles-run-as-herdr-panes.md),
[Ideas and outcomes are markdown records mirrored to issues](decisions/0079-idea-and-outcome-records.md),
[Guardrails change automatically and activate with approval](decisions/0080-guardrails-change-freely-activate-with-approval.md),
[Harness tools are a TypeScript package bundled for skills](decisions/0082-harness-package-bundled-for-skills.md),
[The main ruleset stays active and audit rules sync into a candidate ruleset](decisions/0090-the-main-ruleset-stays-active-and-audit-rules-sync-into-a-candidate-ruleset.md),
[Containment comes from identities and a sandbox, not role guards](decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md),
[The harness bundle is a build output, not a committed file](decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md),
[Writer panes run under macOS sandbox-exec with a writer token over HTTPS](decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md),
[The judge precheck treats developer tooling as no behaviour change](decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md),
[Writers may edit hook test files, while the hooks stay protected](decisions/0100-writers-may-edit-hook-test-files-while-the-hooks-stay-protected.md),
[Harness developer tools may make deterministic steps tools; the freeze covers guards](decisions/0101-harness-developer-tools-may-make-deterministic-steps-tools-the-freeze-covers-guards.md),
[The judge precheck treats .mise.toml as developer tooling](decisions/0102-the-judge-precheck-treats-mise-toml-as-developer-tooling.md),
[The judge precheck treats the kore lint config as developer tooling](decisions/0103-the-judge-precheck-treats-the-kore-lint-config-as-developer-tooling.md),
[The judge precheck treats the release workflow as developer tooling](decisions/0105-the-judge-precheck-treats-the-release-workflow-as-developer-tooling.md),
[The judge precheck accepts a contract once its expand step is proven](decisions/0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md),
[The judge precheck treats the ruleset files as developer tooling](decisions/0108-the-judge-precheck-treats-the-ruleset-files-as-developer-tooling.md),
[The judge approves a pull request through its own tool before it merges](decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md),
[The judge precheck treats the PR declaration workflow as developer tooling](decisions/0110-the-judge-precheck-treats-the-pr-declaration-workflow-as-developer-tooling.md),
[The judge precheck treats the live workflow as developer tooling](decisions/0112-the-judge-precheck-treats-the-live-workflow-as-developer-tooling.md),
[The delivery loop's role set](decisions/0117-the-delivery-loop-s-role-set.md),
[Retro proposals are filed as ideas by a tool](decisions/0118-retro-proposals-are-filed-as-ideas-by-a-tool.md),
[Each harness idea is measured on a primary metric only it moves](decisions/0119-each-harness-idea-is-measured-on-a-primary-metric-only-it-moves.md),
[Recommended decisions go to an advisor, reserved decisions to the owner](decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md),
[The Orchestrator is a tick with judgment panes](decisions/0121-the-orchestrator-is-a-tick-with-judgment-panes.md),
[Writer panes act as the owner and the judge is an App](decisions/0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md),
[The main session waits and sends through harness tools, not guards](decisions/0123-the-main-session-waits-and-sends-through-harness-tools-not-guards.md),
[The main-session figures are recorded behind a flag, for the repository's own scans](decisions/0124-the-main-session-figures-are-recorded-behind-a-flag-for-the-repository-s-own-scans.md),
[Writer cost is read per merged change by the first launch's tier](decisions/0125-writer-cost-is-read-per-merged-change-by-the-first-launch-s-tier.md),
[A writer's idea is read from its pull request and recorded on pr.linked](decisions/0126-a-writer-s-idea-is-read-from-its-pull-request-and-recorded-on-pr-linked.md),
[The judge precheck treats the opt-in footprint and ingress measurement helpers as developer tooling](decisions/0129-the-judge-precheck-treats-the-opt-in-footprint-and-ingress-measurement-helpers-as-developer-tooling.md),
[Agent sessions follow hc's model behind a Terminals port](decisions/0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md),
[A session's token is made inside its launch wrapper from the identity store](decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md),
[The orchestrator asks the advisor when no rule picks the next step](decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md),
[A deterministic merge tool merges on the principles review verdict](decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md),
[Goal check decides an idea's outcome from observed evidence](decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md),
[The judge precheck treats issue forms as developer tooling](decisions/0196-the-judge-precheck-treats-issue-forms-as-developer-tooling.md),
[A pull request's secret scan reads only the commits it adds](decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md),
[Factory roles start from their own definitions behind a flag](decisions/0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md),
and [The judge precheck treats the .codex/skills links as developer tooling](decisions/0199-the-judge-precheck-treats-the-codex-skills-links-as-developer-tooling.md).

Not relied on: [Role tokens reach panes through a FIFO handoff](decisions/0096-role-tokens-reach-panes-through-a-fifo-handoff.md)
is superseded by [A session's token is made inside its launch wrapper from the identity store](decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md), and [The judge precheck also counts the golden-path load helpers and the ingress measurement as developer tooling](decisions/0130-the-judge-precheck-also-counts-the-golden-path-load-helpers-and-the-ingress-measurement-as-developer-tooling.md)
is `proposed`.

It also leans on [Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)
(platform-wide), [Every pull request carries evidence tied to its head commit](../../decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)
(platform), and [Lanes are products built from capabilities](../../decisions/0190-lanes-are-products-built-from-capabilities.md)
(platform), for the product lanes the glossary will name.

## Open questions

For #2573 unless a question says otherwise.

1. **Guard items against the containment rule.** [Containment comes from identities and a sandbox, not role guards](decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md) says containment comes
   from identities and a sandbox, not role guards. #2100 is closed as not planned
   under #2676, and the read-only role guard is removed
   ([Read-only roles are bounded by their role definitions, not the role-read-only guard](decisions/0202-read-only-roles-are-bounded-by-their-role-definitions-not-the-role-read-only-guard.md)).
   Items #2101 and #2105 stay open and ask for role guards, and #2019 (closed) was
   titled "with their own guards".
   Whether those items fit the rule is undecided here. Any refusal of them goes
   to the batched owner brief #2306, not into this charter.
2. **A writer budget.** Item #1988 asks for a 100K cumulative token budget for
   writers. [Writer panes run under macOS sandbox-exec with a writer token over HTTPS](decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md) covers the writer's token, not a budget, so no accepted ADR
   decides a limit. This needs a decision before the domain offers it.
3. **Goal check is missing from the map's row.** #2023 is goal check
   ([Goal check decides an idea's outcome from observed evidence](decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)).
   [Evidence and activation](../evidence-activation/CHARTER.md) says it is this
   domain's and labelled `product-factory`, but the products table lists it in
   Evidence and activation's row, and this domain's row does not list it.
4. **Unowned files.** `docs/agents/**` holds the lanes notes, and no charter's
   `owns:` names it. The PR secret-scan and declaration workflows under
   `.github/workflows/` are not named in any charter either. Nor is the harness
   outside `tools/harness/src/` (its package files, tests, scripts, wizards and
   integration specs), except the few paths
   [Names and certificates](../names-certificates/CHARTER.md) and
   [Evidence and activation](../evidence-activation/CHARTER.md) claim. Its lock
   file is the platform owner's ([context map](../context-map.md)).
5. **Homonyms.** "Judge" is an identity (`kore-judge`), an app ([Writer panes act as the owner and the judge is an App](decisions/0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md)) and a
   role, and `tools/harness/src/judge/` is the precheck. "Guard" is a hook that
   enforces an AGENTS.md rule and a role guard that [Containment comes from identities and a sandbox, not role guards](decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md) does not count as
   containment. "Session" is an hc session and `session spawn`. "Ledger" is the
   stage ledger here and the rollout schema ledger in Platform releases. "Lane" is
   [Lanes are products built from capabilities](../../decisions/0190-lanes-are-products-built-from-capabilities.md)'s product lane, which is platform-homed. "Candidate" and "outcome" are
   already on the context map's list of terms with two meanings.
6. **For #2306, not decided here.** A refusal of role guards, if the owner wants
   one, drops #2100, #2101 and #2105, so it goes to the batched brief, not into a
   refusal in this charter (question 1).
7. **Map items no capability decides.** The context map sends #1978 and
   #2100–#2108 to this domain. Items #2100, #2101 and #2105 are question 1.
   Items #1978, #2020, #2021, #2102–#2104 and #2106–#2108 are not decided by any
   capability here, so they stay open for #2573.

Challenger sign-off: pending.
