---
status: active
summary: The terms the Factory delivery loop uses in its own sense, from the role definition and the launch wrapper to the merge tool, the principles verdict, the idea record and the harness bundle; shared terms link the context map and the root glossary, and the homonyms the map does not list stay open for #2573.
last-verified: 2026-11-30
---

# Factory delivery loop glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the delivery loop terms (idea, safety pattern, two-way door, decision
brief, default on silence, owner inbox), the flag terms (feature flag, environment
flag, harness flag) and _shape_ from the work graph. The root glossary defines
these terms this domain uses in its own sense, and this glossary links them
rather than repeating them: [idea](../../../GLOSSARY.md#delivery-loop) and
[outcome](../../../GLOSSARY.md#delivery-loop) (delivery loop),
[writer](../../../GLOSSARY.md#agent-roles),
[orchestrator](../../../GLOSSARY.md#agent-roles),
[precheck](../../../GLOSSARY.md#agent-roles),
[harness](../../../GLOSSARY.md#self-improvement),
[guardrail](../../../GLOSSARY.md#self-improvement),
[tier](../../../GLOSSARY.md#self-improvement) and
[primary metric](../../../GLOSSARY.md#self-improvement) (self-improvement).

## Roles and sessions

**Role**:
An agent in the delivery loop's fixed role set, each with a default tier
([ADR 0117](../../decisions/0117-the-delivery-loop-s-role-set.md#decision)).
Each role's definition is one file in `.claude/agents/`.
_Avoid_: Persona, bot

**Role definition**:
The file in `.claude/agents/` that declares a role's tier and instructions. A
role starts from it as an hc session, and the `factory-roles` flag that once chose
between two copies was retired by #2669
([ADR 0198](../../decisions/0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md)).
_Avoid_: Prompt, config

**Launch wrapper**:
The wrapper a session starts in. It makes the session's token inside the wrapper,
from the identity store, and then starts the session
([ADR 0179](../../decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md#decision)).
_Avoid_: Launcher, shim

**Terminals port**:
The boundary through which agent sessions reach hc's model of terminals, so
hc's model is reached through one port
([ADR 0178](../../decisions/0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md#decision)).
_Avoid_: Adapter (alone), driver

## Writers and the advisor

**Writer sandbox**:
The OS sandbox a writer pane runs under. It confines the pane's writes to its
worktree
([ADR 0095](../../decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision)).
_Avoid_: Container, jail

**Writer token**:
The token a writer pane uses over HTTPS, made in its launch wrapper. It is not
the judge's identity, and no other role holds it
([ADR 0095](../../decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision);
[ADR 0091](../../decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md#decision)).
_Avoid_: Password, personal access token

**Advisor**:
The read-only role that takes a recommended decision
([ADR 0120](../../decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md#decision)).
Its decision grants no permission, and the asking pane's guards and consent gates
still apply.
_Avoid_: Reviewer, approver

**Reserved decision**:
A decision the advisor does not take. It goes to the owner
([ADR 0120](../../decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md#decision)).
_Avoid_: Owner decision (alone), escalation

**Tick**:
One run of the orchestrator. It calls no model for a step a rule decides, and it
asks the advisor when no rule picks the next step
([ADR 0121](../../decisions/0121-the-orchestrator-is-a-tick-with-judgment-panes.md#decision);
[ADR 0186](../../decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md#decision)).
_Avoid_: Loop, cron job

**Writer cost**:
The cost of a merged change's writer, read per merged change by the first
launch's tier
([ADR 0125](../../decisions/0125-writer-cost-is-read-per-merged-change-by-the-first-launch-s-tier.md#decision)).
A writer token budget is not decided, so _budget_ has no meaning here yet
(see open questions).
_Avoid_: Spend, budget

## Merging and the precheck

**Principles verdict**:
The verdict of the principles review on one pull request at its exact head. The
merge tool acts on no other verdict
([ADR 0187](../../decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision)).
_Avoid_: Approval, LGTM

**Merge tool**:
The deterministic tool that merges a pull request, through the judge's identity,
only on the principles verdict at its exact head. The judge approves through its
own tool before it merges
([ADR 0187](../../decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision);
[ADR 0109](../../decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md#decision)).
_Avoid_: Auto-merge, bypass

**Developer tooling**:
A path the judge precheck classes as no behaviour change, each named by the ADR
that classes it
([ADR 0099](../../decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md#decision)).
_Avoid_: Infrastructure, harness code

**Added commits**:
The commits a pull request adds to its base. The pull request's secret scan reads
only these
([ADR 0197](../../decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md#decision)).
_Avoid_: Branch history, diff

## Ideas and outcomes

**Idea record**:
The markdown file in `docs/ideas/` that states an idea and its expected outcome,
mirrored to an issue
([ADR 0079](../../decisions/0079-idea-and-outcome-records.md#decision)).
_Avoid_: Ticket, task

**Goal check**:
The check that decides an idea's outcome from observed evidence
([ADR 0189](../../decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)).
_Avoid_: Acceptance check, verification

**Retro proposal**:
A proposal a retro writes, which a tool files as an idea
([ADR 0118](../../decisions/0118-retro-proposals-are-filed-as-ideas-by-a-tool.md#decision)).
_Avoid_: Finding, action item

## The harness

**Harness bundle**:
The built package of the harness that skills run. `mise run harness-build` builds
it, and it is never committed
([ADR 0082](../../decisions/0082-harness-package-bundled-for-skills.md#decision);
[ADR 0092](../../decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md#decision)).
_Avoid_: Committed bundle, dist

**Candidate ruleset**:
The ruleset that audit rules sync into before promotion. Audit mode comes first,
and the main ruleset stays active
([ADR 0090](../../decisions/0090-the-main-ruleset-stays-active-and-audit-rules-sync-into-a-candidate-ruleset.md#decision)).
_Avoid_: Candidate (alone), staging ruleset

## Terms with two meanings

These words mean something else elsewhere. The context map's
[Terms with two meanings](../context-map.md#terms-with-two-meanings) lists each
pair, and each domain keeps its own sense.

- **Contract** (shape): the render-only step of a capability's chain, under
  [ADR 0192](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md).
  Database change uses it for a contract migration.
- **Outcome**: the observed result that closes an idea, as above. Evidence and
  activation uses it for one activation window's verdict on an app flag.
- **Tier**: the model and effort a role runs at. Data services uses it for a
  tenancy level.
- **Candidate**: the candidate ruleset, as above. Images and App release uses
  it for its candidate, an image digest, as the context map's list of terms with
  two meanings gives it.

## Open questions

These four words also have homonyms the map does not list, so they are not
defined here. They stay open for [#2573](https://github.com/corekraft/kore/issues/2573)
(the charter's open question 5):

- **Judge**: an identity (`kore-judge`), an app (ADR 0122), a role, and the
  precheck's package.
- **Guard**: a hook that enforces an AGENTS.md rule, and a role guard that
  ADR 0091 does not count as containment.
- **Session**: an hc session and `session spawn`.
- **Ledger**: the stage ledger here, and the rollout schema ledger in Platform
  releases.

**Lane** is not listed here: ADR 0190's product lane is one of the context map's
[shared terms](../context-map.md#shared-terms), so it is linked there.
