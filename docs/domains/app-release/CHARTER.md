---
status: active
summary: App release pipeline delivers each service from git by signed digest through the delivery ApplicationSet. Under "The platform bumps the app record and the judge merges it dark" (accepted 2026-12-02), it also turns a signed candidate into a bump with no human, merges it by checklist, reverts an unhealthy deploy and orders each app's queue; it never builds, signs or admits an image, or decides a flag.
last-verified: 2026-11-29
owns:
  [
    "docs/domains/app-release/**",
    "infra/charts/golden-path-delivery/**",
    "infra/catalog/schemas/service-release.schema.json",
    "tools/kore/src/platform/golden-path-delivery*",
    "tools/kore/src/platform/golden-path-args*",
    "tools/kore/integration/config/golden-path-delivery-chart.spec.ts",
    "tools/kore/integration/config/golden-path-app-delivery-chart.spec.ts",
    "tools/kore/integration/config/golden-path-delivery-databases-chart.spec.ts",
    "tools/kore/integration/config/golden-path-app-images-chart.spec.ts",
    "tools/kore/integration/config/fixtures/golden-path-delivery-*",
    "tools/kore/integration/config/fixtures/service-release-*",
    "tools/*/integration/contracts/app-release/**",
    "tools/kore/src/app-release/**",
  ]
---

# App release pipeline

An application commits freely to its own repository. The platform decides what
reaches the cluster. App release pipeline is the path between the two. It
takes a service's signed image digest into git and lets Argo CD deploy it, so
a release is a change to this repository and a rollback is a revert of it.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **Each golden-path service delivered from git by signed digest**
  (capability `service-delivery-by-digest`). The delivery ApplicationSet
  generates one Argo CD Application per registered service, and each deploys its
  workload by digest, never by tag. Decided by
  [Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md) and
  [Run a Backstage and an Argo CD for the platform organization's operators](../portal/decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md).
  It ships behind `platform-argocd-delivery`, on in local from a recorded live
  run (idea 0047) and off on vps.

### Built on "The platform bumps the app record and the judge merges it dark"

The rest of this domain's offer rests on
[The platform bumps the app record and the judge merges it dark](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md),
accepted on #2498 (2026-12-02). Its capabilities are listed in
`CAPABILITIES.md`; the items below are built.

- **The record digest.** A service runs the digest its release file names, and
  the release lock's template digest only when it names none. #1569 built it
  behind `app-delivery` as the expand step; #2499 is the contract step that drops
  the fallback after the soak.
- **Candidate to bump pull request with no human** (#1575). The platform polls
  each app's repository for a signed candidate and verifies it. It has Images
  copy it by digest into the vps registry and verify the copy (#2502), and only
  then opens a bump pull request from its own identity.
- **The bump checklist merge** (#1576). A bump merges only when every item of
  a fixed checklist passes, with no agent pane and no person. A failure leaves
  the pull request open with the failed item named.
- **The automatic revert and the rejected list** (#1577). A bump whose
  Application is not Synced and Healthy within its revert window is reverted
  through git, and its digest is never bumped again. Its code ships behind
  `app-delivery-revert`, off in every overlay.
- **One delivery queue per app** (#1578). A revert and a flag turned off go
  first, a bump next, and a flag turned on waits while a bump is in flight or
  watched. Its queue code ships behind `app-delivery-queue`, off in every
  overlay.

## What it does not offer

Each line below is "not today". Each would come as a filed capability
request, unless it restates a rule cited beside it.

- **Building, evaluating, signing or attesting an image.** App release
  pipeline does not offer it today; it would come as a filed capability
  request. Images offers it through the platform workflow (#1565), and this
  domain consumes its signed candidates.
- **Deploying by tag.** Never offered: images deploy by signed digest
  ([Platform principles](../../principles/platform/README.md), Deploy often from one trusted release).
- **Rolling an app back through Helm.** Not offered: Argo CD is the one owner
  of a delivered workload, so a rollback is a git revert
  ([Platform principles](../../principles/platform/README.md), One owner per resource). Platform
  releases owns the refusal of a Helm rollback of an Argo CD-owned release
  (#1541, #2122).
- **Rolling a migration back.** App release pipeline does not offer it today;
  it would come as a filed capability request, against Database change safety,
  which owns migrations (#1579). Today a revert returns the digest and leaves
  the schema as it is.
- **Deciding or holding an app flag's state.** App release pipeline does not
  offer it today; it would come as a filed capability request. App flags holds
  the state (#1571), and Evidence and activation decides when a flag turns on
  (#1524). This domain orders their pull requests in its queue (#1578).
- **A delivery an app repository triggers by calling in.** Not offered today;
  it would come as a filed capability request. Delivery is planned as a pull
  (#1575).
- **Promotion of a digest between environments.** Not offered today. It would
  come as a filed capability request; #1163 (paused) holds the Kargo ADR it
  would need first.
- **A compatibility check between two apps' APIs.** Not offered today; it would
  come as a filed capability request. An app tests its own API contract.
- **A mirror of app source, or delivery while kore-agents or GitHub is down.**
  Not offered today; either would come as a filed capability request. Running
  apps keep running, because Argo CD keeps syncing the last merged state.

## Next to other domains

- **Images** signs and attests each candidate (#1565), trusts the platform
  workflow by exact SHA subject (#1568, which blocks #1575) and owns the vps
  registry and its tailnet forward
  ([The controller reaches a managed registry through a forward over the tailnet](../images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md)).
  Images also refills the registry on a rebuild (#1661), and copies and verifies
  each candidate this domain bumps (#2502, a request from this domain).
- **App flags** holds each app's flag state (#1571), and has asked this domain
  to hand that state to each service's Application (#2495).
- **Evidence and activation** opens the flag-on pull requests that this domain's
  queue orders (#1524, #1578).
- **Database change safety** runs each release's migrations before the rollout
  and gates a contract release (#1579). Today a revert leaves the schema as it
  is.
- **Golden-path app kit** owns the workload chart each delivered Application
  renders (`infra/charts/golden-path-workload`), and mounts the flag state
  (#2494).
- **Operator portal and GitOps** runs Argo CD. This domain owns the
  ApplicationSet that delivers services through it, and reads its Applications'
  health (#1577).
- **Suborg tenancy** moves delivery into each suborg's namespace and project
  (#1554). That ticket changes this domain's ApplicationSet.
- **Name serving** derives each Service's host once for the composition and
  the ApplicationSet (#1242).
- **Factory delivery loop** owns the merge tool and the `kore-judge` identity a
  bump merges through
  ([A deterministic merge tool merges on the principles review verdict](../factory/decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md)).
- **Ship an app from push to flag-on** proves the whole path end to end (#1580
  in local, #1581 on vps).

## Invariants

- **Deploy by signed digest.** Every delivered workload runs a signed digest,
  never a tag, and image admission still decides what runs
  ([Platform principles](../../principles/platform/README.md), Deploy often from one trusted release;
  [Run a Backstage and an Argo CD for the platform organization's operators](../portal/decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md#decision)).
- **A release is a change in git.** A deploy is a merged change to this
  repository and Argo CD applies it; Kore never reconciles a delivered workload
  itself
  ([Platform principles](../../principles/platform/README.md), Each app requests its desired state from its own
  repository; [Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md#decision);
  [Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md)).
- **One owner of a delivered workload.** Argo CD owns it, so nothing installs,
  upgrades or rolls it back through Helm
  ([Platform principles](../../principles/platform/README.md), One owner per resource).
- **Dark until proven.** A new delivery path ships behind a flag that is off in
  every overlay, and only `harness flag activate` turns it on after a recorded
  live-run outcome for that flag and environment
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **A merge goes through the judge's path.** A delivery pull request merges only
  through the judge
  ([The judge approves a pull request through its own tool before it merges](../factory/decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md),
  and
  [A deterministic merge tool merges on the principles review verdict](../factory/decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md)'s
  merge tool once `factory-merge` is on), never by a raw `gh pr merge`.
- **Validated before any render.** A release file is schema-checked before
  anything renders or reaches a cluster, and a bad digest is refused, naming the
  file and the fix
  ([Platform agent principles](../../principles/platform-agents/README.md), An agent is a first-class user).
- **A deploy is done only when Healthy.** A delivered Application counts only
  once it is Synced and Healthy
  ([Platform principles](../../principles/platform/README.md), It just works).
- **Side effects through the runner.** The delivery code reaches `gh`, cosign,
  crane and `kubectl` only through the injectable runner, so every rule is
  testable without a cluster.
- **Provider-neutral.** The ApplicationSet and the release file name no provider;
  provider specifics live in the environment overlay
  ([Platform principles](../../principles/platform/README.md), Applications use
  open standards).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `infra/charts/golden-path-delivery/**`: the delivery ApplicationSet and the
  Service records Application. The context map places this chart here.
- `tools/kore/src/platform/golden-path-delivery*` and `golden-path-args*`: the
  module that composes the chart's values and passes them to Helm, and its
  unit specs.
- `infra/catalog/schemas/service-release.schema.json` and the
  `service-release-*` fixtures: the release file the platform writes, with its
  digests, attestation references and rejected list.
- The delivery chart's integration specs and their `golden-path-delivery-*`
  golden files.
- `tools/*/integration/contracts/app-release/**`: the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: the app eval in `tools/kore/src/delivery/`, which is the
  platform workflow's evaluate step (Images, App flags and Database change
  safety); the app record reader and rules in `tools/kore/src/config/app-record*`;
  and the `golden-path-workload-release-*` golden files, which render
  Golden-path app kit's chart. The delivery pass that #1575 to #1578 build is
  added here when its first file lands.

## Capability requests

App release pipeline files requests against:

- **Images:** the signed, attested candidate (#1565), the trust list by exact
  SHA subject (#1568), and the copy of a candidate into the vps registry with its
  signatures checked there, through the [The controller reaches a managed registry through a forward over the tailnet](../images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md) forward (#2502). #1568 and
  #2502 block #1575.
- **App flags:** the per-app flag state its queue orders (#1571).
- **Database change safety:** migrations that run before the rollout ([App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md),
  `proposed`).
- **Operator portal and GitOps:** the Argo CD Applications #1577 watches.
- **Factory delivery loop:** the merge tool and judge identity a bump merges
  through ([A deterministic merge tool merges on the principles review verdict](../factory/decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md)). #1588 revises [The judge approves a pull request through its own tool before it merges](../factory/decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md) for it.

The context map's row for this domain does not yet name Factory delivery loop
or #2502; that follow-up is the context map's owner's. Requests filed against
App release pipeline: #2495 (App flags).

## Open questions

- **Is [The platform bumps the app record and the judge merges it dark](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md) accepted?** Yes, on #2498 (2026-12-02), so the bump pipeline is
  a capability. The owner had answered its questions on #1485 (2026-11-20). How
  the bump checklist meets [A deterministic merge tool merges on the principles review verdict](../factory/decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md)'s merge tool was part of #2498's question.
- **Which namespace a delivered service runs in.** The ApplicationSet still
  creates `<service>--<environment>`, while [A suborg is the namespace, quota and trust boundary of its services](../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md) (`accepted`) gives each
  suborg one namespace. #1554 settles it.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[The platform bumps the app record and the judge merges it dark](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md)
(`proposed`). It moves into `decisions/` here with #2422.
