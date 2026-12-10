---
status: active
summary: The capabilities the Factory delivery loop offers, each decided by an accepted ADR, with its status written by harness capability status from its evidence, its flag or the reason it has none, the products it serves and its items.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: role-sessions,
      title: "Delivery roles run as agent sessions from their definitions in .claude/agents",
      status: decided,
      flag: none,
      flag-reason: "The factory-roles flag was retired by #2669, and its retirement is Evidence and activation's; a role's session changes nothing a cluster runs by itself",
      products: [factory],
      items: [],
      decided-by: [78, 117, 178, 179, 198],
      environments: {},
    },
    {
      id: sandboxed-writers,
      title: "Writer panes run under an OS sandbox that confines writes to their worktree, with a writer token of their own",
      status: decided,
      flag: none,
      flag-reason: "A containment rule for writer panes; it changes nothing a cluster runs",
      products: [factory],
      items: [],
      decided-by: [95, 122],
      environments: {},
    },
    {
      id: advisor-handoff,
      title: "A recommended decision goes to a read-only advisor, a reserved one to the owner, and the orchestrator asks the advisor when no rule picks the next step",
      status: decided,
      flag: none,
      flag-reason: "Routing of decisions and the orchestrator's ticks; a decision grants no permission and changes nothing a cluster runs",
      products: [factory],
      items: [],
      decided-by: [120, 121, 186],
      environments: {},
    },
    {
      id: principles-merge,
      title: "The merge tool merges a pull request only on the principles verdict at its exact head, through the judge's identity",
      status: decided,
      flag: none,
      flag-reason: "A merge of a reviewed change; what a merge ships is gated by its own flags and proof, not by this capability",
      products: [factory],
      items: [],
      decided-by: [109, 187],
      environments: {},
    },
    {
      id: light-path,
      title: "A pull request that declares no behaviour change or a feature flag may merge with one writer and one judge, behind the light-path flag",
      status: decided,
      flag: light-path,
      products: [factory],
      items: [4230],
      decided-by: [249],
      environments: {},
    },
    {
      id: judge-precheck,
      title: "The judge precheck classes named developer tooling as no behaviour change, and accepts a contract once its expand step is proven",
      status: decided,
      flag: none,
      flag-reason: "A read-only classification of a pull request's paths and evidence; it changes nothing a cluster runs",
      products: [factory],
      items: [],
      decided-by: [99, 102, 103, 105, 107, 108, 110, 112, 129, 196, 199],
      environments: {},
    },
    {
      id: idea-records,
      title: "Each idea is a record that a goal check closes on observed evidence, and each harness idea names one primary metric",
      status: decided,
      flag: none,
      flag-reason: "Records and checks over the repository and its evidence; they change nothing a cluster runs",
      products: [factory],
      items: [],
      decided-by: [79, 80, 118, 119, 189],
      environments: {},
    },
    {
      id: writer-records,
      title: "A writer's idea is read from its pull request and recorded on it, and its cost is read per merged change",
      status: decided,
      flag: none,
      flag-reason: "Read-only recording from pull requests and the first launch's tier; it changes nothing a cluster runs",
      products: [factory],
      items: [],
      decided-by: [125, 126],
      environments: {},
    },
    {
      id: main-session-waits,
      title: "The main session waits and sends through harness tools, not through guard rules",
      status: decided,
      flag: none,
      flag-reason: "A tool rule for the main session's waits and sends; it changes nothing a cluster runs",
      products: [factory],
      items: [],
      decided-by: [123],
      environments: {},
    },
    {
      id: pr-secret-scan,
      title: "A pull request's secret scan reads only the commits that pull request adds",
      status: decided,
      flag: none,
      flag-reason: "A CI scan that only reads; it changes nothing a cluster runs",
      products: [factory],
      items: [],
      decided-by: [197],
      environments: {},
    },
    {
      id: harness-bundle,
      title: "The harness is a TypeScript package bundled for skills, and its bundle is built, never committed",
      status: decided,
      flag: none,
      flag-reason: "A build output of the harness; it changes nothing a cluster runs",
      products: [factory],
      items: [],
      decided-by: [82, 92],
      environments: {},
    },
    {
      id: candidate-ruleset,
      title: "Audit rules sync into a candidate ruleset, and the main ruleset stays active",
      status: decided,
      flag: none,
      flag-reason: "GitHub ruleset configuration for pull requests, audit mode first; it changes nothing a cluster runs",
      products: [factory],
      items: [],
      decided-by: [90],
      environments: {},
    },
    {
      id: verdict-carry,
      title: "The judge carries a verdict across a clean merge of main, read at merge time, behind a flag that is off",
      status: decided,
      flag: verdict-carry,
      products: [factory],
      items: [],
      decided-by: [250],
      environments: {},
    },
  ]
---

# Factory delivery loop capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

Every capability here serves one product, this domain's own, so no row of the
[context map](../context-map.md#who-asks-whom) files a request against it.
None is a single ranked cross-domain product, so none needs a pre-fill entry in
[`ranking.yaml`](../ranking.yaml).

None of the twelve has a `shape:impl` item yet, so the status command counts
each as `decided` by its accepted ADR, not `built`.

## role-sessions

Each delivery role is an agent session that starts from its one definition in
`.claude/agents/`, with the environment that names its sender.

- **Decided by**
  [ADR 0078](decisions/0078-agent-roles-run-as-herdr-panes.md#decision),
  [ADR 0117](decisions/0117-the-delivery-loop-s-role-set.md#decision),
  [ADR 0178](decisions/0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md#decision),
  [ADR 0179](decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md#decision)
  and [ADR 0198](decisions/0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md#decision)
  (accepted).
- **Flag:** none. The `factory-roles` flag was retired by #2669, and its
  retirement is Evidence and activation's. A session changes nothing a cluster
  runs by itself.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## sandboxed-writers

A writer pane runs under an OS sandbox that confines its writes to its worktree,
with a writer token of its own, and it acts as the owner while the judge is an
app.

- **Decided by**
  [ADR 0095](decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision)
  and [ADR 0122](decisions/0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md#decision)
  (accepted).
- **Flag:** none. A containment rule for writer panes.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## advisor-handoff

A recommended decision goes to a read-only advisor and a reserved one to the
owner. The orchestrator is a tick that calls no model for a step a rule decides,
and it asks the advisor when no rule picks the next step.

- **Decided by**
  [ADR 0120](decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md#decision),
  [ADR 0121](decisions/0121-the-orchestrator-is-a-tick-with-judgment-panes.md#decision)
  and [ADR 0186](decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md#decision)
  (accepted).
- **Flag:** none. An advisor's decision grants no permission, and the asking
  pane's guards and consent gates still apply.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## principles-merge

The merge tool merges a pull request only on the principles verdict at its exact
head, through the judge's identity. The judge approves through its own tool
before it merges.

- **Decided by**
  [ADR 0109](decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md#decision)
  and [ADR 0187](decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision)
  (accepted).
- **Flag:** none. A merge of a reviewed change; what it ships is gated by that
  change's own flags and proof.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## light-path

A pull request that declares the no-behaviour-change or feature-flagged pattern
may merge with one writer and one judge, with no principles-review session in
its path. The route is behind the `light-path` flag, which is off in local.

- **Decided by**
  [The light path has no effect while factory-merge is on](decisions/0249-the-light-path-has-no-effect-while-factory-merge-is-on.md#decision)
  (accepted).
- **Flag:** `light-path`, declared in `infra/catalog/flags.yaml`. It applies to
  local only, and it is `false` there.
- **Products:** Factory delivery loop.
- **Items:** [Light path: a no-behaviour-change or flag-off pull request merges
  with one writer and one judge](https://github.com/corekraft/kore/issues/4230).
- **Environments:** none turned on.

## judge-precheck

The judge precheck classes each named developer-tooling path as no behaviour
change, and it accepts a contract once its expand step is proven. Each path is
named by the ADR that classes it.

- **Decided by**
  [ADR 0099](decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md#decision),
  [ADR 0102](decisions/0102-the-judge-precheck-treats-mise-toml-as-developer-tooling.md#decision),
  [ADR 0103](decisions/0103-the-judge-precheck-treats-the-kore-lint-config-as-developer-tooling.md#decision),
  [ADR 0105](decisions/0105-the-judge-precheck-treats-the-release-workflow-as-developer-tooling.md#decision),
  [ADR 0107](decisions/0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md#decision),
  [ADR 0108](decisions/0108-the-judge-precheck-treats-the-ruleset-files-as-developer-tooling.md#decision),
  [ADR 0110](decisions/0110-the-judge-precheck-treats-the-pr-declaration-workflow-as-developer-tooling.md#decision),
  [ADR 0112](decisions/0112-the-judge-precheck-treats-the-live-workflow-as-developer-tooling.md#decision),
  [ADR 0129](decisions/0129-the-judge-precheck-treats-the-opt-in-footprint-and-ingress-measurement-helpers-as-developer-tooling.md#decision),
  [ADR 0196](decisions/0196-the-judge-precheck-treats-issue-forms-as-developer-tooling.md#decision)
  and [ADR 0199](decisions/0199-the-judge-precheck-treats-the-codex-skills-links-as-developer-tooling.md#decision)
  (accepted).
- **Flag:** none. A read-only classification of a pull request's paths and
  evidence.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## idea-records

Each idea is a markdown record in `docs/ideas/`, mirrored to an issue. A goal
check decides its outcome from observed evidence, a retro proposal is filed as
an idea by a tool, each harness idea names one primary metric that only it
moves, and a guardrail changes freely but turns on only with approval.

- **Decided by**
  [ADR 0079](decisions/0079-idea-and-outcome-records.md#decision),
  [ADR 0080](decisions/0080-guardrails-change-freely-activate-with-approval.md#decision),
  [ADR 0118](decisions/0118-retro-proposals-are-filed-as-ideas-by-a-tool.md#decision),
  [ADR 0119](decisions/0119-each-harness-idea-is-measured-on-a-primary-metric-only-it-moves.md#decision)
  and [ADR 0189](decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)
  (accepted).
- **Flag:** none. Records and checks over the repository and its evidence.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## writer-records

A writer's idea is read from its pull request and recorded on it, and the cost
of a merged change is read per merged change by the first launch's tier.

- **Decided by**
  [ADR 0125](decisions/0125-writer-cost-is-read-per-merged-change-by-the-first-launch-s-tier.md#decision)
  and [ADR 0126](decisions/0126-a-writer-s-idea-is-read-from-its-pull-request-and-recorded-on-pr-linked.md#decision)
  (accepted).
- **Flag:** none. Read-only recording from pull requests.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## main-session-waits

The main session waits and sends through harness tools, not through guard
rules.

- **Decided by**
  [ADR 0123](decisions/0123-the-main-session-waits-and-sends-through-harness-tools-not-guards.md#decision)
  (accepted).
- **Flag:** none. A tool rule for the main session.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## pr-secret-scan

A pull request's secret scan reads only the commits that pull request adds.

- **Decided by**
  [ADR 0197](decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md#decision)
  (accepted).
- **Flag:** none. A CI scan that only reads.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## harness-bundle

The harness is a TypeScript package bundled for skills, and its bundle is a
build output, never committed.

- **Decided by**
  [ADR 0082](decisions/0082-harness-package-bundled-for-skills.md#decision)
  and [ADR 0092](decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md#decision)
  (accepted).
- **Flag:** none. A build output of the harness.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## candidate-ruleset

Audit rules sync into a candidate ruleset before promotion, and the main ruleset
stays active.

- **Decided by**
  [ADR 0090](decisions/0090-the-main-ruleset-stays-active-and-audit-rules-sync-into-a-candidate-ruleset.md#decision)
  (accepted).
- **Flag:** none. GitHub ruleset configuration for pull requests, in audit mode
  first.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## verdict-carry

The judge carries a verdict across a clean merge of main, read at merge time,
behind a flag that is off.

- **Decided by**
  [The judge carries a verdict across a clean merge of main, read at merge time](decisions/0250-the-judge-carries-a-verdict-across-a-clean-merge-of-main-read-at-merge-time.md#decision)
  (accepted).
- **Flag:** `verdict-carry`, off in local. It turns on only after a recorded
  live outcome shows one carry and one refusal.
- **Products:** Factory delivery loop.
- **Items:** none filed.
- **Environments:** none.

## Not yet a capability

Each of these is in the charter's open questions, and no accepted ADR decides
it, so the status command would refuse it.

- **Writer token budget.** Item #1988 asks for a 100K cumulative token budget
  for writers. ADR 0095 covers the writer's token, not a limit
  ([charter](CHARTER.md), question 2).
- **Role guards.** #2100 is closed as not planned under #2676, and the read-only
  role guard is removed ([ADR 0202](decisions/0202-read-only-roles-are-bounded-by-their-role-definitions-not-the-role-read-only-guard.md)).
  Items #2101 and #2105 stay open and ask for role guards. ADR 0091 says
  containment comes from identities and a sandbox, not role guards, so whether
  they fit is open ([charter](CHARTER.md), question 1).
- **Map items no capability decides.** Items #1978, #2020, #2021, #2102–#2104
  and #2106–#2108 ([charter](CHARTER.md), question 7).
- **Developer tooling for golden-path load helpers.** ADR 0130, which would make
  the judge precheck count them as developer tooling, is `proposed`, so it is
  not decided here.
