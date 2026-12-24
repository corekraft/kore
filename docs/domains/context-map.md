---
status: active
summary: The domains and cross-domain products of the Product Lanes Plan and the kore-api domain, each with its slug and open items, the dormant domains, who files capability requests against whom, shared terms, homonym pairs, and the files the platform owner holds.
last-verified: 2026-12-18
owner: platform
owns:
  [
    "AGENTS.md",
    "README.md",
    "CONTRIBUTING.md",
    "GLOSSARY.md",
    "CHANGELOG.md",
    ".gitattributes",
    ".gitignore",
    ".mise.toml",
    "sgconfig.yml",
    "ast-grep/**",
    ".prettierignore",
    ".prettierrc.json",
    ".release-please-manifest.json",
    "release-please-config.json",
    ".sops.yaml",
    ".trufflehog-exclude",
    ".trufflehog-exclude-tree",
    "tools/kore/package-lock.json",
    "tools/harness/package-lock.json",
    "docs/index.md",
    "docs/decisions/**",
    "docs/products/**",
    "docs/domains/context-map.md",
    "docs/domains/terms-with-two-meanings.md",
    "docs/domains/shared-domain-terms-operator-portal-to-kore-cli.md",
    "infra/plans/**",
  ]
---

# Context Map

Read this file right after [`AGENTS.md`](../../AGENTS.md). It names every
domain and cross-domain product, gives each a slug, lists the open items each
one owns, and says who asks whom for capabilities. Then read your domain's
`docs/domains/<slug>/CHARTER.md`, its glossary, and only the ADRs your task
touches ([Each domain keeps its own charter, capabilities, glossary and ADRs](../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

The domains come from the [Product Lanes Plan](../../infra/plans/18-product-lanes.md)'s
[Draft Product Map](../../infra/plans/18-product-lanes.md#draft-product-map), as
amended by the owner's
[domain map decisions](../../infra/plans/18-product-lanes.md#domain-map-decisions-owner-2026-11-28-on-recommendation)
and the domains grilling of 2026-11-28 (spec #2157). The terms used here
(domain, dormant domain, domain product, cross-domain product, charter) are
defined in [Product lanes](product-lanes.md).

## Slugs

A slug names three things at once: the `product-<slug>` label on GitHub, the
`docs/domains/<slug>/` folder, and the charter in it. Cross-domain products get
a label but no folder. The slug `none` exists only for the `product-none` label.
The `platform` owner has no slug in the table below: it is not a product, has
no lane and gets no label.

## Products and items

The table below is read by the product labelling script (#2283) and the
product label check (#2284). Its layout is fixed:

- It sits between two HTML comment lines, `products:begin` and
  `products:end`, each a whole line of the form `<!-- name -->`. Only the
  table sits between them, and each marker line appears once in the file.
- It has exactly four columns, in this order: `Slug`, `Kind`, `Name`, `Items`.
- `Slug` matches `^[a-z][a-z0-9-]*$` and appears in one row only.
- `Kind` is one of `domain`, `dormant`, `cross-domain` or `none`.
- `Name` is plain text with no `|`.
- `Items` is `none`, or open issue numbers written `#<number>` and separated by
  `, `. An issue number appears in one row only. Pull requests are never listed;
  a pull request's product comes from the label on its linked issue.
- Rows run in this order: the 21 domain products, the 16 in the order of the
  map in [Product Lanes Plan](../../infra/plans/18-product-lanes.md), and then
  kore-api, undercurrent, identity, agent-runtime and lanes, the dormant domains, the cross-domain products, then `none`.

A change to the layout is a change to this contract and to both scripts at once.

<!-- products:begin -->

| Slug                | Kind         | Name                               | Items                                                                                                                 |
| ------------------- | ------------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| images              | domain       | Images: supply and trust           | #1565, #1567, #1568, #1661                                                                                            |
| app-release         | domain       | App release pipeline               | #1575, #1576, #1577, #1578                                                                                            |
| app-flags           | domain       | App flags                          | #1571, #1585                                                                                                          |
| golden-path         | domain       | Golden-path app kit                | #1572, #1573, #1841                                                                                                   |
| database-change     | domain       | Database change safety             | #1586, #1587, #1579                                                                                                   |
| suborgs             | domain       | Suborg tenancy                     | #1554, #1557, #1582, #1583                                                                                            |
| secrets             | domain       | Secrets                            | #1594, #1595, #1599, #1601, #1998, #1605                                                                              |
| host-node           | domain       | Host and node                      | #1537, #1538, #1500, #1506, #1628, #1632, #1668, #1501                                                                |
| platform-releases   | domain       | Platform releases                  | #1597, #1600, #1602, #1541, #2122                                                                                     |
| evidence-activation | domain       | Evidence and activation            | #1524, #1530, #1562, #1566, #2022, #1989                                                                              |
| data-protection     | domain       | Data protection and recovery       | #1644, #1647, #1649, #1650, #1652, #1654, #1655, #1657, #1658, #1659, #1660, #1663, #1664, #1665, #1670, #1671, #2115 |
| name-serving        | domain       | Name serving                       | #1626, #1634, #1636, #1642, #1653, #1673, #1675                                                                       |
| names-certificates  | domain       | Names and certificates             | #1622, #1623, #1624, #1625, #1640, #1645, #1678                                                                       |
| signals-alerts      | domain       | Signals and alerts                 | #1516                                                                                                                 |
| factory             | domain       | Factory delivery loop              | #1988, #2019, #2020, #2021, #2023, #1978, #2100, #2101, #2102, #2103, #2104, #2105, #2106, #2107, #2108               |
| mesh-security       | domain       | Mesh and network security          | none                                                                                                                  |
| kore-api            | domain       | Kore API: tenant state as data     | none                                                                                                                  |
| undercurrent        | domain       | Undercurrent: the factory view     | none                                                                                                                  |
| identity            | domain       | Identity and access                | #1138, #1139, #1140, #1141, #1142, #1143                                                                              |
| agent-runtime       | domain       | Agent runtime: agents in sandboxes | none                                                                                                                  |
| lanes               | domain       | Lanes: work structured to live     | none                                                                                                                  |
| telemetry           | dormant      | Telemetry                          | #1134, #1135, #1136, #1137, #1179, #1180, #1181, #1182                                                                |
| policy              | dormant      | Admission policy                   | none                                                                                                                  |
| portal              | dormant      | Operator portal and GitOps         | #2037, #1358                                                                                                          |
| data-services       | dormant      | Data services                      | none                                                                                                                  |
| local-environment   | dormant      | Local environment                  | #2052                                                                                                                 |
| cli                 | dormant      | Kore CLI                           | none                                                                                                                  |
| catalog-engine      | dormant      | Catalog engine                     | none                                                                                                                  |
| ship-an-app         | cross-domain | Ship an app from push to flag-on   | #1588, #1580, #1581, #1534                                                                                            |
| suborg-sandbox      | cross-domain | A suborg is a safe sandbox         | #1559, #1603                                                                                                          |
| host-maintenance    | cross-domain | Host maintenance with no hand      | #1545, #1539                                                                                                          |
| rebuild-the-box     | cross-domain | Rebuild the box                    | #1662, #1672                                                                                                          |
| names-on-vps        | cross-domain | Names serve on vps                 | #1646, #1648, #1651                                                                                                   |
| none                | none         | No product yet                     | #1546                                                                                                                 |

<!-- products:end -->

### How the items were placed

- Each item sits in the row the [Product Lanes Plan](../../infra/plans/18-product-lanes.md)'s map gives it. Domain 11's range
  "1644–1665" is resolved to the open issues in it that no other row claims:
  #1645 is Names and certificates', #1653 Name serving's, #1646, #1648 and
  #1651 Names serve on vps', #1661 Images' and #1662 Rebuild the box's.
- Items the map names outside its rows: #1605 spans Secrets and Database change
  safety and sits with Secrets, whose OpenBao it moves the credential into;
  #1978 and the `retro`-labelled tracking issues #2100 to #2108 go to
  Factory delivery loop (grilling Q9); #1501 goes to Host and node, which owns
  the one maintenance window.
- #2115, the owner's purchases, sits with Data protection and recovery: the
  map's only unfiled capability it blocks is the off-host backup target. It
  stays a `shape:decision` item and also blocks Names and certificates.
- #1546 carries `product-none` with a reason, a temporary audit finding; the
  labelling pass (#2285) gives it a product once one is clear. #1566 carries
  `product-evidence-activation` and sits in that row.
- #1501 and #1585 close as decided (one maintenance window owned by Host and
  node; #1585 duplicates #1524). They stay listed until #2285 closes them.
- Items the map names that have since closed are left out: #1556, #1540,
  #2118, #2055 and #1502. The map's pull requests are merged: #2123 (Factory
  delivery loop), #2126 and #2127 (Mesh and network security).
- Spanning tickets sit in one row here and are split by #2303, #2304 and
  #2305: the original stays as the integration ticket, and each domain's part
  becomes a capability request that blocks it.
- Dormant rows list the open issues outside the map that are plainly their
  own (#2037, paused OBI, Weaver and OpenFGA items, and untriaged
  #2052), so the script labels them; see Dormant domains.
- Other open issues the map does not name are placed by the labelling pass (#2285),
  script first and then by each domain researcher. Specs and plan rollups get
  no label.

## Exempt from the product label

The product label check (`harness products check`, #2284) does not report the
open containers that span products. A container carries no single
`product-<slug>` label, and the check recognises one in one of three ways:

- A **spec** carries the `spec` label.
- A **concept** rollup carries the `concept` label.
- Any other container has neither a label nor a body marker, so the table below
  names it, with its kind and why. The check never guesses from a title or a
  body. A row whose issue is no longer open is itself a finding, so remove the
  row when its issue closes, or when it gains its `concept` label.

The kinds are `grilling-source` (filed for a grilling session), `delivery-rollup`
(a ticket that lists gaps across products) and `concept` (a concept rollup that
lacks its label).

<!-- exempt:begin -->

| Issue | Kind            | Reason                                                                                                                                                          |
| ----- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #1122 | grilling-source | Filed for a grilling session: its body opens "Filed by the main session at the owner's request, for a grilling session"; it spans products and specs specify it |
| #1146 | grilling-source | Filed for a grilling session, as #1122: spans products and specs specify it                                                                                     |
| #1221 | grilling-source | Filed for a grilling session, as #1122: spans products and specs specify it                                                                                     |
| #1404 | delivery-rollup | Delivery rollup of three gaps across Names and certificates, Host and node, and Images; no body marker                                                          |
| #1483 | concept         | Platform v1 concept 5; lacks the concept label, so it is listed here until #2285 adds the label                                                                 |

<!-- exempt:end -->

## Domain products

The 21 domains: the 16 the owner settled, kore-api, which
[Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190)
adds, and undercurrent, which
[Undercurrent is a platform service that keeps the records of every subject Kore runs](../decisions/0306-undercurrent-is-a-platform-service-that-keeps-the-records-of-every-subject-kore-runs.md)
adds. Identity has its lane under [the Access and Grants Plan](../../infra/plans/26-access-and-grants.md). Agent runtime, which
[Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
adds. Lanes, which
[A product envoy and a lane lead run each product, the owner sets weights, and Lanes moves work by events](../decisions/0318-a-product-envoy-and-a-lane-lead-run-each-product-the-owner-sets-weights-and-lanes-moves-work-by-events.md)
splits from factory, adds. Each has one lane. Capabilities in short come from the map, and for
kore-api, identity, agent-runtime and lanes from their charters, which state them in full.

| Slug                | Capabilities, in short                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| images              | Signed, attested candidates; admission by signer at a SHA; vps registry refilled by digest                             |
| app-release         | Candidate to bump PR with no human; checklist merge; automatic revert; reverts before bumps                            |
| app-flags           | Per-app flag state mounted into the pod                                                                                |
| golden-path         | BFF and static frontend read flags; a signed-in BFF scales                                                             |
| database-change     | Shadow-rehearsed migrations; recorded break-glass; contract only after soak and a fresh backup                         |
| suborgs             | Services per suborg; no data loss on delete; sandbox teardown; declared egress                                         |
| secrets             | OpenBao per suborg; scoped, rotated secrets; values off argv and disk; token rotation reaches its users                |
| host-node           | Eviction before OOM; windowed k3s upgrades; rehearsal k3s; one port table; host backup target; the window              |
| platform-releases   | Measured memory sizing; one rollback owner per release                                                                 |
| evidence-activation | Clearances with provenance, what a verification outcome proves, activation windows, flag governance and retirement     |
| data-protection     | Daily backup, restore, scratch clone, OpenBao snapshot, ledger copy, restorable proof                                  |
| name-serving        | Gateways and listeners per suborg; served from the record; hostname ownership                                          |
| names-certificates  | Internal zone on the tailnet; ACME DNS-01 and HTTP-01; public records; registration expiry                             |
| signals-alerts      | Disk and volume alerts; the single notify-only alert path and its contract                                             |
| factory             | Spawn with guards; fixed advisor handoff; merge on the principles verdict; writer token limit                          |
| mesh-security       | Ambient enrollment; inbound capture and its bypass trade-offs                                                          |
| kore-api            | None decided yet; the spec offers tenant state as data, a resource and task API, and self-service registration         |
| undercurrent        | The cockpit; registration by each owner; agent state from OpenTelemetry; factory band, agent statistics and spend      |
| identity            | Who may call a component: workload principals, one OPA authorizer, operator sign-in, Grants, short-lived tokens        |
| agent-runtime       | Agent sandboxes started, listed and stopped through an API; warm pool; steering through Herdr; archive of each session |
| lanes               | Wayfinder and claims; owner weights and product queues; request states; rules on events; owner digest; lanes view      |

## Dormant domains

[What a dormant domain is, and how it gets a lane](dormant-domains.md).

- [Telemetry (`telemetry`)](dormant-telemetry.md)
- [Admission policy (`policy`)](dormant-admission-policy.md)
- [Operator portal and GitOps (`portal`)](dormant-operator-portal-and-gitops.md)

### Data services (`data-services`)

An app claims a PostgreSQL database through a platform API and gets a fixed
connection Secret; later tiers add document, key-value, Kafka and object
stores.

- Evidence: [Expose PostgreSQL as a namespaced Crossplane platform API](data-services/decisions/0008-crossplane-postgresql-platform-api.md), [Scope PostgreSQL API permissions, status, and retained-data discovery](data-services/decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md), [Reference app database access and schema migration](data-services/decisions/0024-reference-app-database-access.md), [Tier data services between per-claim instances, shared stores, and dedicated tenant stores](data-services/decisions/0048-data-service-tenancy-tiers.md), [Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](data-services/decisions/0049-data-store-implementations.md), [The PostgreSQL composition becomes a chart that takes database routes behind database-routes](data-services/decisions/0137-the-postgresql-composition-becomes-a-chart-that-takes-database-routes-behind-database-routes.md), [Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](data-services/decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md).
- Next to the 19: Database change safety owns migrations against the database
  ([App migrations run before the rollout, expand first and contract after the soak](database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)); Data protection and recovery owns its backups and restores ([Local export and restore of retained data](data-protection/decisions/0029-local-export-and-restore.md), [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md));
  Suborg tenancy owns the Organization and Service APIs ([Scope the Organization and Service platform APIs to the cluster](suborgs/decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md), [A suborg is the namespace, quota and trust boundary of its services](suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md));
  Name serving owns the Gateway listener database routes attach to
  ([The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](name-serving/decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md)). The Crossplane Functions release ([Crossplane Functions are their own release with readiness checks](catalog-engine/decisions/0023-crossplane-functions-own-release-and-readiness.md)) is the catalog
  engine's.
- Code: `infra/apis/postgresql/**`, `infra/charts/crossplane-postgresql-rbac/**`,
  `tools/kore/src/config/service-data.ts` and
  `tools/kore/src/platform/database-persistence*`. The Organization and Service
  compositions in `infra/charts/platform-apis/` stay with Suborg tenancy, and
  the `cluster/backup-*` and `export*` modules with Data protection and recovery.
- Items: none.

### Local environment (`local-environment`)

A developer brings the whole platform up on one machine with `kore local up`,
resumes it, shares one cluster across worktrees and tears it down.

- Evidence: [Recover the local tunnel on demand, not with a supervisor](local-environment/decisions/0060-tunnel-recovery-on-demand.md) (superseded), 0076, 0085, 0094, 0131.
- Next to the 19: Images owns the registry, the local one included, and local
  signing and publishing into k3d ([Deliver locally signed images by digest into the local cluster](images/decisions/0015-local-signed-image-delivery.md), [Publish to the registry on k3d through the node's containerd client](images/decisions/0083-k3d-publishes-through-the-node-containerd-client.md), [Trust the registry CA on k3d through a mounted CA directory](images/decisions/0084-k3d-registry-trust-through-a-mounted-ca-directory.md), [Cosign reads the pinned kubeconfig from a file descriptor](images/decisions/0087-cosign-reads-the-pinned-kubeconfig-from-a-file-descriptor.md), and [The local registry is reached by name, and its port-forward is retired](images/decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md) for
  reaching the local registry by name); Names and certificates owns
  `kore.internal`, the platform DNS and the local CA ([Issue the local TLS certificate before installing the Gateway](names-certificates/decisions/0013-local-tls-before-gateway.md), [Local names resolve through platform DNS and one loopback entry point](names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md), [Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](names-certificates/decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md), [The local domain is kore.internal and kore.local stays a deprecated alias](names-certificates/decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md), [The kore.local listener and the 8443 mapping are removed](names-certificates/decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md));
  Evidence and activation owns what a local proof clears ([Local proof clears a flag for every non-local environment](evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)).
  Waiting for the API server after k3d starts ([Restart readiness and transient kubectl retry](catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md)) is the catalog
  engine's.
- Code: `tools/kore/src/local/**`, the `k3d-*` and `cluster*` modules in
  `tools/kore/src/cluster/`, `infra/environments/local/**`,
  `tools/kore/src/cli/commands-local.ts`, `tools/kore/src/config/k3d-errors.ts`
  and `tools/kore/src/runtime/host-*.ts`. The k3d registry trust and local
  image modules in `tools/kore/src/images/` stay with Images.
- Items: #2052, untriaged.

### Kore CLI (`cli`)

An operator runs one `kore` command that coordinates upstream tools, with
structured output, pinned contexts, consent before destruction, validation
before any mutation and actionable errors.

- Evidence: [Implement `kore` as a Node.js TypeScript executable](cli/decisions/0001-kore-typescript-cli.md), [Give each upstream tool one responsibility](../decisions/0002-tool-responsibility-boundaries.md), [Keep provider specifics in environment overlays](../decisions/0012-environment-overlays-hold-provider-specifics.md), [Render for portability and redact rendered output](catalog-engine/decisions/0021-render-redaction-and-portability-rendering.md) (the portability check, which refines
  0012), 0036.
- Next to the 19: each domain owns its own commands; the CLI owns the command
  table, output, contexts, the injectable runner, journals and locks. What the
  commands converge is the catalog engine's.
- Code: the `cli*`, `context*`, `output*`, `mutation*`, `flags*`, `commands.ts`
  and `index.ts` modules in `tools/kore/src/cli/` (each `commands-*.ts` stays
  with the domain whose command it is), `tools/kore/src/diagnostics/**`, the
  `runner*`, `journal*`, `lock*`, `processes*`, `retry*`, `request-timeout*`
  and `watchdog*` modules in `tools/kore/src/runtime/`, and the `validate*`,
  `schema-subset*`, `overlay-*` and `environment-errors*` modules in
  `tools/kore/src/config/`.
- Items: none.

### Catalog engine (`catalog-engine`)

Kore converges an environment from the catalog: it installs each release in
the catalog's order and phase, waits on readiness checks that also drive
status, diagnoses a failure fast and names its cause, and resumes from a
partial run.

- Evidence: [Declare releases, ownership, and versions in the catalog](catalog-engine/decisions/0011-catalog-owned-releases-and-versions.md), [One set of readiness checks for waits and status](catalog-engine/decisions/0016-release-readiness-checks-drive-wait-and-status.md), [Render for portability and redact rendered output](catalog-engine/decisions/0021-render-redaction-and-portability-rendering.md) (redacting rendered output), 0023, 0027,
  0035, 0057, 0063, 0065, 0067 (the readiness manifest), 0086, 0088, 0089.
- Next to the 19: Platform releases owns sizing and the one rollback owner per
  release ([Platform releases reach vps by a recorded rollout and roll back by revert](platform-releases/decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md), [Rollback goes through the release owner and host maintenance never drains](platform-releases/decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md); #1541, #2122), and the engine applies what it
  decides. Admission policy owns the gate the readiness manifest opens. The
  engine is its own dormant domain, so no capability moves into one of the 19.
  If Platform releases later wants to absorb it, it files a capability
  request. That would move a capability into one of the 19, so it goes to the
  owner as a brief.
- Code: `infra/catalog/components.yaml`, `infra/catalog/readiness.yaml`,
  `infra/helm-plugins/kore-patch/**`, the `bootstrap*`, `readiness*`,
  `fail-fast*`, `reconcile*`, `render*`, `up.ts`, `status*`, `lifecycle*`,
  `patches*`, `apiserver-ready*`, `staged-configuration*`, `crd-ownership-*`,
  `helm.ts` and `helm-support.ts` modules in `tools/kore/src/platform/`, the
  `order*`, `readiness*`, `component-values*`, `crd-ownership*` and
  `patch-validation*` modules in `tools/kore/src/config/`, and
  `tools/kore/src/cluster/readiness.ts`. The domain-specific `helm-*` argument
  modules stay with their domains. The `readiness-gateway*` modules are carved
  out of `readiness*` and stay with Name serving (#2741).
- Items: none.

## Cross-domain products

A cross-domain product owns only the integration: the end-to-end contract, the
glue, the end-to-end live proof and the activation. It never changes a
domain's code; it files a capability request into the domain's backlog and is
blocked by it
([Lanes are products built from capabilities](../decisions/0190-lanes-are-products-built-from-capabilities.md)).

A product, domain or cross-domain, owns the contract tests it writes as a
requester: `tools/<package>/integration/contracts/<slug>/**`
([Work is shaped as decision, contract, flagged implementation, live proof and activation](../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md),
#2172). A domain lists its own folder in its charter's `owns:`; a cross-domain
product's is listed in the table below.

The table below is read by the pull-request-outside-product audit (#2286). Its
layout follows the products table: it sits between the comment lines
`cross-domain:begin` and `cross-domain:end`, with exactly four columns in this order: `Slug`, `Result`, `Needs`, `Owns`. `Needs`
is the slugs of the domains it asks, separated by `, `. `Owns` is the glob
patterns over tracked paths it owns, each in backticks and separated by `, `.
No end-to-end live spec exists yet for any of the five; the ticket that writes
one adds its path to `Owns`.

<!-- cross-domain:begin -->

| Slug             | Result                                                                                                                                                                                                         | Needs                                                                                              | Owns                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| ship-an-app      | A real app goes from signed candidate to a platform-activated flag on vps                                                                                                                                      | images, app-release, app-flags, golden-path, database-change, evidence-activation, data-protection | `tools/*/integration/contracts/ship-an-app/**`      |
| suborg-sandbox   | Two suborgs isolated in network, secrets and images; clean teardown                                                                                                                                            | images, suborgs, secrets, name-serving                                                             | `tools/*/integration/contracts/suborg-sandbox/**`   |
| host-maintenance | A reboot in the window brings every release back to Ready                                                                                                                                                      | host-node, platform-releases                                                                       | `tools/*/integration/contracts/host-maintenance/**` |
| rebuild-the-box  | The box is rebuilt from git, GHCR and backups ([The box is rebuilt from git, GHCR and backups under a recovery hold](../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md)) | images, host-node, data-protection                                                                 | `tools/*/integration/contracts/rebuild-the-box/**`  |
| names-on-vps     | Internal and public names served end to end                                                                                                                                                                    | host-node, name-serving, names-certificates, signals-alerts (#2709)                                | `tools/*/integration/contracts/names-on-vps/**`     |

<!-- cross-domain:end -->

The end-to-end live specs and glue each one's items will write:

- **ship-an-app:** the local dark launch on a fixture app repository (#1580),
  the vps run of one real app (#1581) and the vps activation from platform
  evidence (#1534); #1588 revises the rules the delivery decisions touch.
- **suborg-sandbox:** the vps live proofs for suborg isolation (#1559) and for
  the OpenBao store, seal and role split (#1603).
- **host-maintenance:** the cold-boot drill (#1545) and the kernel reboot
  playbook with its window (#1539, an integration ticket split by #2303).
- **rebuild-the-box:** holding apps unsynced until their databases are restored
  (#1662) and the rebuild drill on a rehearsal k3s (#1672).
- **names-on-vps:** the internal path's live proof (#1648) and the public probe
  and external path's live proof (#1651).

## Who asks whom

A product files a capability request against the product that would own the
capability, and its ticket is blocked by that request. The cross-domain rows
come from the map; the domain rows are read from the map's items and the ADRs,
and each charter corrects them.

| Product             | Files capability requests against                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ship-an-app         | images, app-release, app-flags, golden-path, database-change, evidence-activation, data-protection                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| suborg-sandbox      | images, suborgs, secrets, name-serving                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| host-maintenance    | host-node, platform-releases                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| rebuild-the-box     | images, host-node, data-protection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| names-on-vps        | host-node, name-serving, names-certificates, signals-alerts (#2709)                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| app-release         | images (#1565, #1568, #2502), app-flags (#1578), database-change ([App migrations run before the rollout, expand first and contract after the soak](database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)), portal (#1577), factory ([A deterministic merge tool merges on the principles review verdict](factory/decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md))                                                                            |
| app-flags           | golden-path (#2494), app-release (#2495)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| golden-path         | app-flags (#1572, #1573), identity (#1841), telemetry ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md)), data-services ([Reference app database access and schema migration](data-services/decisions/0024-reference-app-database-access.md))                                                                                                                                                                                                            |
| database-change     | data-protection (#1579, #1652, #1657, #1658), secrets (#1605), golden-path (#2506), app-release (#1577)                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| suborgs             | secrets ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](secrets/decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)), name-serving (#1634), images ([Namespaces delivered from git are enrolled in image admission by their creator](images/decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md)), mesh-security (#1583)                                                          |
| secrets             | host-node ([The OpenBao static seal key is a recorded exception to no plaintext on disk](secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md))                                                                                                                                                                                                                                                                                                                                                |
| platform-releases   | host-node ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)), portal (#1541, #2122), catalog-engine ([Platform releases reach vps by a recorded rollout and roll back by revert](platform-releases/decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md)), images (the release image lock), factory (the signer guard's per-job gate) |
| evidence-activation | app-flags (#1571), signals-alerts (#1530), telemetry (the evidence set)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| data-protection     | host-node (#1668), secrets (#1659), signals-alerts (#1665), data-services ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md))                                                                                                                                                                                                              |
| name-serving        | names-certificates (#1634, #1636), host-node (#1628)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| names-certificates  | secrets (#1998), signals-alerts (#1622)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| signals-alerts      | mesh-security (owner decision; only for a signal past the mesh that Telemetry cannot provide), telemetry (the signals alerts read)                                                                                                                                                                                                                                                                                                                                                                                                              |
| telemetry           | mesh-security ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](telemetry/decisions/0062-telemetry-proofs-and-mesh-identity.md))                                                                                                                                                                                                                                                                                                                                                                                      |
| identity            | mesh-security ([Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md))                                                                                                                                                                                                                                                                                                                                                                |
| portal              | identity ([Backstage reads the Argo CD view as its own service account, gated by the operators policy](portal/decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md))                                                                                                                                                                                                                                                                                                                     |
| data-services       | name-serving ([Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](data-services/decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md))                                                                                                                                                                                                                                                                                           |
| local-environment   | images ([Deliver locally signed images by digest into the local cluster](images/decisions/0015-local-signed-image-delivery.md)), names-certificates ([Local names resolve through platform DNS and one loopback entry point](names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md)), cli, catalog-engine ([Restart readiness and transient kubectl retry](catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md))                                                |
| kore-api            | suborgs, name-serving, secrets, identity, images, policy, app-release, golden-path, data-services, data-protection                                                                                                                                                                                                                                                                                                                                                                                                                              |
| policy              | evidence-activation, app-release, suborgs, catalog-engine, images                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| undercurrent        | kore-api, factory, telemetry, data-protection, signals-alerts, identity, images, app-release, platform-releases, portal, secrets, evidence-activation, app-flags                                                                                                                                                                                                                                                                                                                                                                                |
| agent-runtime       | host-node, identity, secrets, telemetry, data-protection, images                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| lanes               | agent-runtime, undercurrent, app-flags, identity, factory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

Host and node, Factory delivery loop, Mesh and network security, the Kore CLI
and the catalog engine file no requests yet.

## The platform owner

The `platform` owner holds the repository's root files. It has no lane, no
label, no capabilities and no glossary of its own. Its owned files are the
`owns:` list in this file's front matter, in the same form a charter uses, and
the ownership check (#2279) counts it as a charter. The list is a YAML flow
sequence, and Prettier ends it with a trailing comma, as it will every
charter's; the front-matter parser (#2278) reads it.

- **Why here and not a platform charter:** a `docs/domains/platform/` folder
  would look like a domain with no capabilities, glossary or decisions, and
  platform-wide ADRs stay in `docs/decisions/`, not in a domain folder. This
  file is already the one statement every agent reads, so the platform's list
  lives in its front matter.
- **What it owns:** AGENTS.md, CONTRIBUTING.md, the root README, glossary and changelog, root
  configuration, the npm lockfiles, `docs/index.md`, the vision, this map,
  `infra/plans/` and `docs/decisions/`, where platform-wide ADRs stay after
  each domain's ADRs move out. The release lock
  `infra/catalog/images.lock.json` is not a dependency lockfile; Images'
  charter places it.
- **How its files change:** only with the principles review, and
  [Recommended decisions go to an advisor, reserved decisions to the owner](factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)'s
  reserved list still routes to the owner.
- **Handing a file to a domain:** a charter that needs one of these files (for
  example `.sops.yaml` for Secrets) asks for it before its charter merges; once
  both have merged, moving it is a change of resource owner and goes to the
  owner as a brief.

## Shared terms

A term with one meaning in every domain is defined once, in this map, and every
domain glossary links to it. The root glossary is this map's term index; each
domain's move pull request brings its shared terms here (#2314). The shared
terms today:

- **Product lanes:** capability, domain, dormant domain, domain product,
  cross-domain product, charter, context map and platform-wide ADR, defined
  in [Product lanes](product-lanes.md), and code domain, defined below
  under [Testing](#testing).
- **Lane:** defined below under [Lane](#lane), since the product-lane terms use
  it without defining it.
- **Delivery loop:** ADR, idea, safety pattern, two-way door, one-way door,
  decision brief, default on silence and owner inbox, defined below under
  [Delivery loop](#delivery-loop); outcome stays in the
  [root glossary](../../GLOSSARY.md#delivery-loop).
- **Flags:** feature flag, environment flag, harness flag, flag manifest, proof
  run, retirement, defined in [Flags](flags.md).
- **Undercurrent:** Undercurrent, agent, agent state, subject, subject kind,
  defined in the [Undercurrent glossary](undercurrent/GLOSSARY.md).
- **Cockpit:** cockpit, registered service, snapshot, publisher, glance stage, activation cell, uptime state, as-of stamp, verdict, plan view, subject key, alias, record, latest view, change mark, proof record, unbacked, defined in [Cockpit](cockpit.md).
- **Work graph:** shape, needed-to-build edge, needed-to-prove edge, hot-file
  edge, contract test and merge queue, defined below under
  [Work graph](#work-graph).
- **App model:** service, suborg, suborg namespace, app record, grant, defined
  in [App model](app-model.md), with access, reach, caller and scope.
- **Change safety:** capacity budget and maintenance window, defined below
  under [Change safety](#change-safety), not in the root glossary.
- **Domain terms that two or more domains use in one sense:** Argo CD,
  Operator portal, Backstage, Platform organization, Constraint, Dryrun, Deny,
  Admission gate, Namespace activation, Platform namespace, Composition, Database
  claim, Reference app, Retention label, Local environment, Local overlay,
  Profile, Host lease and Environment lock, Platform domain, Run-time value,
  Foreign name and
  Distroless runtime image, Internal zone, defined once below under
  [Shared domain terms](#shared-domain-terms).

### Lane

**Lane**:
The line of work the factory runs for one product: its own backlog, researcher,
challenger, judge and workers. A domain product's lane builds one domain, and a
cross-domain product's lane owns the integration of the domains it needs
([Product lanes](product-lanes.md)). The factory runs one lane per
product ([Lanes are products built from capabilities](../decisions/0190-lanes-are-products-built-from-capabilities.md)).

### Change safety

The two terms the suborgs and platform-releases charters use with the same
meaning. Their accepted definitions were the root glossary's Change safety
section; this map now holds them, and the root glossary no longer does (#2433).

**Capacity budget**:
What one cluster may commit to apps: what the node can allocate, less what the
platform's own pods request. The suborg quotas together may use only a fixed
share of it, so a rollout has headroom. An app that does not fit is refused
before it is delivered.
_Avoid_: Quota (a quota enforces one suborg's share of the budget, it is not the
budget), limit

**Maintenance window**:
The announced time in which the one outage a host needs, a kernel reboot, is
allowed to happen. Everything else about maintenance leaves apps up.
_Avoid_: Downtime, outage window

### Shared domain terms

Each term below is defined once, here, and at least one domain other than the
one it comes from uses it in the same sense. The glossary of the domain each
heading names links to this section rather than repeating the definitions; the
Delivery loop terms come from the factory glossary, and the Flags and App model
terms from the Evidence and activation, Suborg tenancy and App release pipeline
glossaries and the root glossary, which now links here. The Product lanes,
Testing and Work graph terms, and ADR, come from the root glossary.

The terms from Operator portal and GitOps through Kore CLI are defined in [Shared domain terms: Operator portal to Kore CLI](shared-domain-terms-operator-portal-to-kore-cli.md).

#### From Name serving

**Internal zone**:
`<organizationId>.<internal domain>`: the name an organization owns under the
internal domain, beside its public zone, so suborg `api` owns
`api.internal.example.com` on a platform with an external Gateway. On a
one-domain platform the internal zone is the public zone. A suborg states its
internal zone in its record, as it states its zone; the two never coincide
where the domains differ.
_Avoid_: Private zone, tailnet zone

#### From Names and certificates

**Platform domain**:
The one bought domain the platform serves apps under, held as a single zone at
the DNS provider. Every suborg's default names derive from it. The vps overlay
holds the bought domain, `corekraft.ca`; the other environments hold only the
placeholder domain, and a run-time value can override the vps overlay.
_Avoid_: Root domain, base domain

**Run-time value**:
A setting supplied by the environment of the machine that runs Kore and never
committed, for a fact that is public but kept out of the repository, such as
the platform domain or the host's public address. It is not a secret, so it is
not encrypted.
_Avoid_: Local config, env override

**Foreign name**:
A claimed hostname under a domain the platform does not own. It is served only
on the External Gateway, and only after a certificate authority has proved that
its public DNS points at the platform.
_Avoid_: External domain, custom domain

#### From Images

**Distroless runtime image**:
The image an application runs in, holding no shell and no package manager. Images may be built in any stage, but only a distroless one runs.
_Avoid_: Slim image, minimal image

#### Delivery loop

**ADR**:
An architecture decision record in `docs/decisions`: one numbered Markdown file
holding a decision, the context behind it and its consequences, listed in
`docs/index.md`.
_Avoid_: Design doc, decision log

**Idea**:
A proposed change, stated with the outcome it is expected to produce. The
start of the delivery loop.
_Avoid_: Feature request, task

**Safety pattern**:
The declared reason a change is safe to land on trunk: no behaviour change,
feature flagged, dark launched, branch by abstraction, expand and contract, or
staged release, a nonprod release file bump. A change that none of these fits
declares `Safety pattern: none` with one `Reason:` line instead; none is the lack
of a pattern, not one of the patterns, and the judge matches it only for a
revertable fix its own test proves
([A change no pattern fits declares none, with one reason](../decisions/0224-a-change-no-pattern-fits-declares-none-with-one-reason.md)).
_Avoid_: Merge strategy

**Two-way door**:
A change or decision that is behind an off flag or changes no behaviour, is
undone completely by a revert, has no external effect and destroys or
supersedes nothing. Something other than its author judges it so.
_Avoid_: Low-risk, safe decision

**One-way door**:
A change or decision that fails any part of the two-way-door test. It never
takes a default and waits for the owner.
_Avoid_: Risky change

**Decision brief**:
The one-page form in which a decision reaches the owner: question, options,
evidence, recommendation, reversibility and what was tried to make it
reversible, what it unblocks, and its default if it is a two-way door.
_Avoid_: Proposal, RFC

**Default on silence**:
A two-way-door decision taking its recommended option when the owner has not
answered by its stated date.
_Avoid_: Auto-approval, lazy consensus

**Owner inbox**:
The one place the owner reads decisions waiting for them, sorted by how many
items each unblocks.
_Avoid_: Owner queue, needs-the-owner list

#### Testing

**Unit**:
One class, or one function treated as a class with a single method. It is the
thing a unit test exercises.
_Avoid_: Module, component

**Unit test**:
A test of one unit alone. Everything the unit depends on that has behaviour is
replaced with a mock, including pure helpers and other units in its own
domain. Only types, error classes and constants are real. Unit tests gate
every commit.
_Avoid_: Fast test, spec

**Integration test**:
A test that real units from built domains work together. It may run local
processes and use files, but never a cluster or the network. It may replace a
domain's own cluster-facing modules with scripted replies. Integration tests
never gate a commit. They gate a release. The rule for a merge is in
[Refinement, 2026-12-10: the integration jobs run by path](../decisions/0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md#refinement-2026-12-10-the-integration-jobs-run-by-path).
_Avoid_: Script test, wiring test, bundle test

**Live test**:
A test that creates, changes or destroys a cluster. It runs only when asked.
_Avoid_: Integration test, live spec, e2e test

**Runtime proof**:
The record that an agent makes in an agent sandbox when it uses a change in the
running application as its user does. That user is a person or an agent. A
**Proof run** of a platform flag records one. It uses one test
identity inside the audience and one outside it. It names the build, the
environment, the identities, the actions and the result, with a screenshot or
the output for each identity. A passing test is not a runtime proof
([Try it, then observe it](../principles/testing/try-it-then-observe-it.md)).
_Avoid_: Test run, smoke test, e2e, screenshot alone

**Code domain**:
A group of units with one area of responsibility inside one tool. Units in
other code domains reach it only through its public surface. It sits inside
one domain's owned code. Older ADRs and plans call it a domain.
_Avoid_: Domain (that is the capability grouping), package, layer

#### Work graph

**Shape**:
The one kind of step a ticket is in a capability's chain: decision, contract,
implementation, live proof or activation, or developer tooling outside any
chain.
_Avoid_: Ticket type, category

**Needed-to-build edge**:
A blocked-by link without which the blocked ticket cannot be written. Any edge
into a ticket that is not a live proof or an activation.
_Avoid_: Hard dependency

**Needed-to-prove edge**:
A blocked-by link that only a proof needs: an edge into a live-proof or
activation ticket. The build it belongs to proceeds against a stub.
_Avoid_: Soft dependency

**Hot-file edge**:
A blocked-by link that exists only because two tickets change the same file,
so they never run at once.
_Avoid_: Merge conflict, lock

**Contract test**:
A test of the boundary between two products, written and owned by the
product that asks for a capability and passed by the product that provides
it before the request closes.
_Avoid_: Integration test, acceptance test

**Merge queue**:
The single ordered line in which approved pull requests land, one at a time,
each brought up to date with main and re-proven before it merges.
_Avoid_: Auto-merge, merge train

A word with two meanings in different domains is listed in [Terms with two meanings](terms-with-two-meanings.md).

## What reaches the owner from this map

Nothing blocks. No dormant domain claims code or a capability one of the 19
owns. The Environment lock and Cluster lock pair named one lock file; the shared
term Environment lock now defines it and Cluster lock is avoided, so no term
merge goes to the owner from this map. If a challenger or
a charter finds such a claim, or recommends merging two definitions, that
question goes to the owner as an [Product scope and architecture reach the owner as researched, challenged briefs](../decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md) brief. The same holds if Platform
releases later asks to absorb the catalog engine: that moves a capability into
one of the 19, so it reaches the owner as a brief.
