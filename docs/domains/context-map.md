---
status: active
summary: The domains and cross-domain products of plan 18, each with its slug and open items, the dormant domains, who files capability requests against whom, shared terms, homonym pairs, and the files the platform owner holds.
last-verified: 2026-11-30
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
    "docs/vision.md",
    "docs/vision.html",
    "docs/decisions/**",
    "docs/domains/context-map.md",
    "infra/plans/**",
  ]
---

# Context Map

Read this file right after [`AGENTS.md`](../../AGENTS.md). It names every
domain and cross-domain product, gives each a slug, lists the open items each
one owns, and says who asks whom for capabilities. Then read your domain's
`docs/domains/<slug>/CHARTER.md`, its glossary, and only the ADRs your task
touches ([ADR 0193](../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

The domains come from plan 18's
[Draft Product Map](../../infra/plans/18-product-lanes.md#draft-product-map), as
amended by the owner's
[domain map decisions](../../infra/plans/18-product-lanes.md#domain-map-decisions-owner-2026-11-28-on-recommendation)
and the domains grilling of 2026-11-28 (spec #2157). The terms used here
(domain, dormant domain, domain product, cross-domain product, charter) are
defined in [Product lanes](#product-lanes), below in this map.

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
- Rows run in this order: the 16 domain products in the order of plan 18's map,
  the dormant domains, the cross-domain products, then `none`.

A change to the layout is a change to this contract and to both scripts at once.

<!-- products:begin -->

| Slug                | Kind         | Name                             | Items                                                                                                                 |
| ------------------- | ------------ | -------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| images              | domain       | Images: supply and trust         | #1565, #1567, #1568, #1661                                                                                            |
| app-release         | domain       | App release pipeline             | #1575, #1576, #1577, #1578                                                                                            |
| app-flags           | domain       | App flags                        | #1571, #1585                                                                                                          |
| golden-path         | domain       | Golden-path app kit              | #1572, #1573, #1841                                                                                                   |
| database-change     | domain       | Database change safety           | #1586, #1587, #1579                                                                                                   |
| suborgs             | domain       | Suborg tenancy                   | #1554, #1557, #1582, #1583                                                                                            |
| secrets             | domain       | Secrets                          | #1594, #1595, #1599, #1601, #1998, #1605                                                                              |
| host-node           | domain       | Host and node                    | #1537, #1538, #1500, #1506, #1628, #1632, #1668, #1501                                                                |
| platform-releases   | domain       | Platform releases                | #1597, #1600, #1602, #1541, #2122                                                                                     |
| evidence-activation | domain       | Evidence and activation          | #1524, #1530, #1562, #1566, #2022, #1989                                                                              |
| data-protection     | domain       | Data protection and recovery     | #1644, #1647, #1649, #1650, #1652, #1654, #1655, #1657, #1658, #1659, #1660, #1663, #1664, #1665, #1670, #1671, #2115 |
| name-serving        | domain       | Name serving                     | #1626, #1634, #1636, #1642, #1653, #1673, #1675                                                                       |
| names-certificates  | domain       | Names and certificates           | #1622, #1623, #1624, #1625, #1640, #1645, #1678                                                                       |
| signals-alerts      | domain       | Signals and alerts               | #1516                                                                                                                 |
| factory             | domain       | Factory delivery loop            | #1988, #2019, #2020, #2021, #2023, #1978, #2100, #2101, #2102, #2103, #2104, #2105, #2106, #2107, #2108               |
| mesh-security       | domain       | Mesh and network security        | none                                                                                                                  |
| telemetry           | dormant      | Telemetry                        | #1134, #1135, #1136, #1137, #1179, #1180, #1181, #1182                                                                |
| identity            | dormant      | Identity and access              | #1138, #1139, #1140, #1141, #1142, #1143                                                                              |
| policy              | dormant      | Admission policy                 | #2004                                                                                                                 |
| portal              | dormant      | Operator portal and GitOps       | #2037, #1358                                                                                                          |
| data-services       | dormant      | Data services                    | none                                                                                                                  |
| local-environment   | dormant      | Local environment                | #2052                                                                                                                 |
| cli                 | dormant      | Kore CLI                         | none                                                                                                                  |
| catalog-engine      | dormant      | Catalog engine                   | none                                                                                                                  |
| ship-an-app         | cross-domain | Ship an app from push to flag-on | #1588, #1580, #1581, #1534                                                                                            |
| suborg-sandbox      | cross-domain | A suborg is a safe sandbox       | #1559, #1603                                                                                                          |
| host-maintenance    | cross-domain | Host maintenance with no hand    | #1545, #1539                                                                                                          |
| rebuild-the-box     | cross-domain | Rebuild the box                  | #1662, #1672                                                                                                          |
| names-on-vps        | cross-domain | Names serve on vps               | #1646, #1648, #1651                                                                                                   |
| none                | none         | No product yet                   | #1546                                                                                                                 |

<!-- products:end -->

### How the items were placed

- Each item sits in the row plan 18's map gives it. Domain 11's range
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
  own (#2037, paused OBI, Weaver and OpenFGA items, and untriaged #2004 and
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

The 16 domains the owner settled. Each has one lane. Capabilities in short come
from the map; each charter states them in full.

| Slug                | Capabilities, in short                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| images              | Signed, attested candidates; admission by signer at a SHA; vps registry refilled by digest                         |
| app-release         | Candidate to bump PR with no human; checklist merge; automatic revert; reverts before bumps                        |
| app-flags           | Per-app flag state mounted into the pod                                                                            |
| golden-path         | BFF and static frontend read flags; a signed-in BFF scales                                                         |
| database-change     | Shadow-rehearsed migrations; recorded break-glass; contract only after soak and a fresh backup                     |
| suborgs             | Services per suborg; no data loss on delete; sandbox teardown; declared egress                                     |
| secrets             | OpenBao per suborg; scoped, rotated secrets; values off argv and disk; token rotation reaches its users            |
| host-node           | Eviction before OOM; windowed k3s upgrades; rehearsal k3s; one port table; host backup target; the window          |
| platform-releases   | Measured memory sizing; one rollback owner per release                                                             |
| evidence-activation | Clearances with provenance, what a verification outcome proves, activation windows, flag governance and retirement |
| data-protection     | Daily backup, restore, scratch clone, OpenBao snapshot, ledger copy, restorable proof                              |
| name-serving        | Gateways and listeners per suborg; served from the record; hostname ownership                                      |
| names-certificates  | Internal zone on the tailnet; ACME DNS-01 and HTTP-01; public records; registration expiry                         |
| signals-alerts      | Disk and volume alerts; the single notify-only alert path and its contract                                         |
| factory             | Spawn with guards; fixed advisor handoff; merge on the principles verdict; writer token limit                      |
| mesh-security       | Ambient enrollment; inbound capture and its bypass trade-offs                                                      |

## Dormant domains

A dormant domain has accepted ADRs but no item in the owner's map, so it has no
lane. It still gets a charter with `owns:`, a capability list and a glossary,
so that every ADR and every file has a home.

Its row in the products table lists the open issues outside the map that are
plainly its own, so the labelling script gives them its label. A label starts
nothing: the domain stays dormant, with no lane, until the owner ranks it or
one of its items (the product ranking, #2223 to #2226). Its first ranked item
gives it a lane. Until then its items wait, like any unranked item. A
capability request filed against a dormant domain waits the same way, unranked
like #2037, and its requester stays blocked on it until the owner ranks the
domain or the request. Specs get no label and are not listed.

These eight were found by grouping the capabilities that the ADRs decide and
the code implements, never by folder. An ADR named below is evidence for the
grouping, not its classification: the
[classification list](../decisions/classification.yaml) (#2314) places
every ADR, and an ADR named in two places is split there. None of the eight
claims code or a capability one of the 16 owns. Where a dormant domain meets
one of the 16, the line below says which side owns what.

The code lines name the main paths each charter starts its `owns:` from, so
that an overlap with the 16 can be read off the paths. They are a starting
point, not the claim: the charter's `owns:` globs are the claim, and the
ownership check (#2279) tests them mechanically, failing on two charters
owning one file. `tools/kore/src/platform/` and `tools/kore/src/config/` are
code domains that serve many domains, so their files are named one module
family at a time, and #2279 reports each code domain that straddles domains
as an audit finding for the charters to settle.

### Telemetry (`telemetry`)

Apps and the platform send traces, metrics and logs to one pipeline, which
stores them with a retention and keeps tenants apart. It also covers usage
metering and the forensic archive.

- Evidence: ADRs 0010, 0019, 0050, 0051 (retention), 0052, 0053, 0062
  (telemetry proofs), 0140, 0146.
- Next to the 16: Signals and alerts owns the alert rules and the one
  notify-only alert path (ADRs 0114, 0128, 0177, 0182); telemetry owns the
  signals they read. Mesh and network security owns the scrape bypass (#2118).
  The golden-path kit owns the BFF's OpenTelemetry agent (ADR 0046).
- Code: `infra/observability/**`, `infra/charts/otlp-route/**`, the
  dashboards in `infra/charts/service-observability/`, and
  `tools/kore/src/platform/otlp-*.ts`. The alert rules beside the dashboards
  (`service-observability/templates/rules.yaml`) and the `alert-*` modules stay
  with Signals and alerts.
- Items: OBI (#1134 to #1137) and Weaver (#1179 to #1182), all paused.

### Identity and access (`identity`)

People sign in through the platform's Keycloak, and workloads are identified
by mesh principals and authorized by native policy, then by the OPA
authorizer on request context.

- Evidence: ADRs 0007, 0014, 0018, 0040, 0066, 0113.
- Next to the 16: Mesh and network security carries the peer identity that
  identity consumes (ADR 0066). The golden-path kit's signed-in BFF (#1841)
  uses sign-in; it does not own it.
- Code: `infra/charts/keycloak-operator/**`, `keycloak-provider/**`,
  `platform-keycloak/**` and `opa-authorizer/**` under `infra/charts/`,
  `infra/policies/opa/**`, `tools/kore/src/config/identity.ts`, and the
  `identity*`, `keycloak-*`, `authorizer*` and `opa-decision-path*` modules in
  `tools/kore/src/platform/`. The golden-path sign-in checks
  (`golden-path-signin*`, `signin-*`) stay with the kit.
- Items: OpenFGA (#1138 to #1143), paused.

### Admission policy (`policy`)

Cluster-wide Gatekeeper constraints start in audit and move to deny only from
recorded zero-violation evidence, and the application admission gate opens
only when the platform generation is ready.

- Evidence: ADRs 0004, 0017, 0054, 0059 (constraint promotion), 0067 (the
  gate it opens), 0072.
- Next to the 16: each domain owns its own constraints and policies. Images
  owns image admission (ADRs 0005, 0028, 0032, 0073, 0181, 0185); Name serving
  owns the hostname constraint (#1642). Policy owns the engine, the
  audit-first promotion procedure, the shared workload defaults and the gate.
- Next to the 16, on evidence: Evidence and activation owns clearances and
  what a verification outcome proves, including the evidence a promotion reads;
  outcomes are Factory delivery loop's (ADR 0079). Policy owns only the
  constraint promotion procedure (ADRs 0059, 0072), which consumes that
  evidence. The readiness manifest that decides when the gate opens is the
  catalog engine's.
- Code: `infra/policies/gatekeeper/**`, `infra/charts/admission-gate/**`,
  `kore-policy-sync/**`, `kore-workload-defaults/**` and
  `kore-workload-defaults-templates/**` under `infra/charts/`,
  `infra/catalog/gatekeeper-exemptions.yaml`,
  `tools/kore/src/cli/commands-policy.ts`, `tools/kore/src/config/policy-*.ts`
  and `exemption-*.ts`, and the `admission-gate*`, `admission-probe*`,
  `gatekeeper-admission*`, `gate-*`, `gate.live.spec.ts` and `policy-promotion*` modules in
  `tools/kore/src/platform/`. The `image-policy`, `kore-hostname-ownership*`
  and `kore-pvc-ownership*` charts stay with the domains whose rules they hold.
  The hostname test files, `infra/policies/gatekeeper/tests/hostnameownership.yaml`
  and `infra/policies/gatekeeper/tests/objects/host-*.yaml`, are carved out of
  `infra/policies/gatekeeper/**` and stay with Name serving (#2740).
- Items: #2004, untriaged.

### Operator portal and GitOps (`portal`)

Operators see services in Backstage, and Argo CD syncs the configuration phase
and service workloads from git.

- Evidence: ADRs 0041, 0043, 0111, 0180.
- Next to the 16: App release pipeline drives app delivery through the Argo CD
  Applications it watches (#1577); Platform releases owns the rule that an
  Argo CD-owned release never rolls back through Helm (#1541, #2122). Portal
  owns running Argo CD and Backstage, not those rules. Identity provides the
  portal's sign-in.
- Code: `infra/charts/platform-backstage/**`, `platform-config/**` and
  `platform-config-delivery/**` under `infra/charts/`, `images/backstage/**`,
  and the `backstage-*` and `portal-secrets*` modules in
  `tools/kore/src/platform/`. The `golden-path-delivery` chart, which delivers
  services through Argo CD, stays with App release pipeline. The gateway
  templates, `platform-config/templates/gateway*.yaml`, are carved out of
  `platform-config/**` and stay with Name serving (#2739).
- Items: #2037 (the Backstage proxy after a Keycloak upgrade) is open,
  `ready-for-agent` and not paused; #1358 is paused. #2037 is the one item that
  could give portal a lane: portal starts one when the owner ranks portal or
  #2037, and until then #2037 waits unranked, labelled `product-portal`.

### Data services (`data-services`)

An app claims a PostgreSQL database through a platform API and gets a fixed
connection Secret; later tiers add document, key-value, Kafka and object
stores.

- Evidence: ADRs 0008, 0020, 0024, 0048, 0049, 0137, 0139.
- Next to the 16: Database change safety owns migrations against the database
  (ADR 0171); Data protection and recovery owns its backups and restores (ADRs
  0029, 0155); Suborg tenancy owns the Organization and Service APIs (ADRs
  0115, 0165); Name serving owns the Gateway listener database routes attach to
  (ADR 0136). The Crossplane Functions release (ADR 0023) is the catalog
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

- Evidence: ADRs 0060 (superseded), 0076, 0085, 0094, 0131.
- Next to the 16: Images owns the registry, the local one included, and local
  signing and publishing into k3d (ADRs 0015, 0083, 0084, 0087, and 0145 for
  reaching the local registry by name); Names and certificates owns
  `kore.internal`, the platform DNS and the local CA (ADRs 0013, 0132, 0135,
  0175, 0176); Evidence and activation owns what a local proof clears (ADR
  0188). Waiting for the API server after k3d starts (ADR 0065) is the catalog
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

- Evidence: ADRs 0001, 0002, 0012, 0021 (the portability check, which refines
  0012), 0036.
- Next to the 16: each domain owns its own commands; the CLI owns the command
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

- Evidence: ADRs 0011, 0016, 0021 (redacting rendered output), 0023, 0027,
  0035, 0057, 0063, 0065, 0067 (the readiness manifest), 0086, 0088, 0089.
- Next to the 16: Platform releases owns sizing and the one rollback owner per
  release (ADRs 0150, 0153; #1541, #2122), and the engine applies what it
  decides. Admission policy owns the gate the readiness manifest opens. The
  engine is its own dormant domain, so no capability moves into one of the 16.
  If Platform releases later wants to absorb it, it files a capability
  request. That would move a capability into one of the 16, so it goes to the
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
([ADR 0190](../decisions/0190-lanes-are-products-built-from-capabilities.md)).

A product, domain or cross-domain, owns the contract tests it writes as a
requester: `tools/<package>/integration/contracts/<slug>/**`
([ADR 0192](../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md),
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

| Slug             | Result                                                                    | Needs                                                                                              | Owns                                                |
| ---------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| ship-an-app      | A real app goes from signed candidate to a platform-activated flag on vps | images, app-release, app-flags, golden-path, database-change, evidence-activation, data-protection | `tools/*/integration/contracts/ship-an-app/**`      |
| suborg-sandbox   | Two suborgs isolated in network, secrets and images; clean teardown       | images, suborgs, secrets, name-serving                                                             | `tools/*/integration/contracts/suborg-sandbox/**`   |
| host-maintenance | A reboot in the window brings every release back to Ready                 | host-node, platform-releases                                                                       | `tools/*/integration/contracts/host-maintenance/**` |
| rebuild-the-box  | The box is rebuilt from git, GHCR and backups (ADR 0156)                  | images, host-node, data-protection                                                                 | `tools/*/integration/contracts/rebuild-the-box/**`  |
| names-on-vps     | Internal and public names served end to end                               | host-node, name-serving, names-certificates, signals-alerts (#2709)                                | `tools/*/integration/contracts/names-on-vps/**`     |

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

| Product             | Files capability requests against                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| ship-an-app         | images, app-release, app-flags, golden-path, database-change, evidence-activation, data-protection                                                 |
| suborg-sandbox      | images, suborgs, secrets, name-serving                                                                                                             |
| host-maintenance    | host-node, platform-releases                                                                                                                       |
| rebuild-the-box     | images, host-node, data-protection                                                                                                                 |
| names-on-vps        | host-node, name-serving, names-certificates, signals-alerts (#2709)                                                                                |
| app-release         | images (#1565, #1568, #2502), app-flags (#1578), database-change (ADR 0171), portal (#1577), factory (ADR 0187)                                    |
| app-flags           | golden-path (#2494), app-release (#2495)                                                                                                           |
| golden-path         | app-flags (#1572, #1573), identity (#1841), telemetry (ADR 0046), data-services (ADR 0024)                                                         |
| database-change     | data-protection (#1579, #1652, #1657, #1658), secrets (#1605), golden-path (#2506), app-release (#1577)                                            |
| suborgs             | secrets (ADR 0167), name-serving (#1634), images (ADR 0181), mesh-security (#1583)                                                                 |
| secrets             | host-node (ADR 0168)                                                                                                                               |
| platform-releases   | host-node (ADR 0152), portal (#1541, #2122), catalog-engine (ADR 0150), images (the release image lock), factory (the signer guard's per-job gate) |
| evidence-activation | app-flags (#1571), signals-alerts (#1530), telemetry (the evidence set)                                                                            |
| data-protection     | host-node (#1668), secrets (#1659), signals-alerts (#1665), data-services (ADR 0155)                                                               |
| name-serving        | names-certificates (#1634, #1636), host-node (#1628)                                                                                               |
| names-certificates  | secrets (#1998), signals-alerts (#1622)                                                                                                            |
| signals-alerts      | mesh-security (owner decision; only for a signal past the mesh that Telemetry cannot provide), telemetry (the signals alerts read)                 |
| telemetry           | mesh-security (ADR 0062)                                                                                                                           |
| identity            | mesh-security (ADR 0066)                                                                                                                           |
| portal              | identity (ADR 0180)                                                                                                                                |
| data-services       | name-serving (ADR 0139)                                                                                                                            |
| local-environment   | images (ADR 0015), names-certificates (ADR 0132), cli, catalog-engine (ADR 0065)                                                                   |

Host and node, Factory delivery loop, Mesh and network security, Admission
policy, the Kore CLI and the catalog engine file no requests yet.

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
  [ADR 0120](factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)'s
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
  below under [Product lanes](#product-lanes), and code domain, defined below
  under [Testing](#testing).
- **Lane:** defined below under [Lane](#lane), since the product-lane terms use
  it without defining it.
- **Delivery loop:** ADR, idea, safety pattern, two-way door, one-way door,
  decision brief, default on silence and owner inbox, defined below under
  [Delivery loop](#delivery-loop); outcome stays in the
  [root glossary](../../GLOSSARY.md#delivery-loop).
- **Flags:** feature flag, environment flag, harness flag, flag manifest, proof
  run, retirement, defined below under [Flags](#flags).
- **Work graph:** shape, needed-to-build edge, needed-to-prove edge, hot-file
  edge, contract test and merge queue, defined below under
  [Work graph](#work-graph).
- **App model:** service, suborg, suborg namespace, app record, grant, defined
  below under [App model](#app-model).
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
([Product lanes](#product-lanes)). The factory runs one lane per
product ([ADR 0190](../decisions/0190-lanes-are-products-built-from-capabilities.md)).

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

#### From Operator portal and GitOps

**Operator portal**:
The platform organization's Backstage, which its operators sign in to and read
through: the services, their Argo CD view and the clusters, as the operator.
_Avoid_: Developer portal, dashboard, console

**Platform organization**:
The organization the platform runs for itself. Its Backstage and Argo CD live in
it, apart from the tenant organizations' services (ADR 0111).
_Avoid_: Platform tenant, root tenant

**Backstage**:
The developer and operator portal the platform runs, with the Kubernetes plugin
that reads the clusters and the Argo CD view. Operator portal and GitOps runs it;
each service's entry in its catalog is a Catalog entity of that domain.
_Avoid_: Portal UI, service catalog app

**Argo CD**:
The GitOps controller that syncs an Application's chart into its namespace. The
platform runs one for the platform organization, installed in the core phase
(ADR 0043).
_Avoid_: Flux, deployer, pipeline

#### From Admission policy

**Constraint**:
A Gatekeeper constraint: one instance of a template, with the objects it matches
and its enforcement action. Each family is named for the rule it checks, such as
`KoreSecrets` or `KoreMeshEnrollment`. The domain that owns the rule owns the
family (ADR 0017).
_Avoid_: Policy (when one family is meant), rule, check

**Dryrun**:
The enforcement action of a constraint that reports each violation and admits
everything. AGENTS.md calls it audit mode. Every constraint starts in dryrun, and
the admission gate does too (ADRs 0017, 0054).
_Avoid_: Audit mode (in the code), warn mode, report-only

**Deny**:
The enforcement action of a constraint that refuses each violating object. A
constraint reaches it only through its promotion record (ADRs 0059, 0072).
_Avoid_: Enforce, block mode, enforcing

**Admission gate**:
The one Gatekeeper constraint, `KoreApplicationAdmission`, that refuses
application workloads, PostgreSQL claims and namespace activations outside the
platform namespaces while the gate is closed or stale. Bootstrap writes it at
runtime, and it is not kept in the repository. It ships in dryrun, and only a
promotion to deny lets the cluster refuse (ADRs 0004, 0054).
_Avoid_: Gate (alone), admission check, kill switch

**Namespace activation**:
The label `platform.kore.dev/activation-generation` that bootstrap puts on an
application namespace, naming the generation it was activated for. A label that
names another generation, or one a non-bootstrap identity sets or removes, is
refused (ADR 0054).
_Avoid_: Activation (alone), enablement, opt-in

**Platform namespace**:
A namespace the admission gate never gates: the system namespaces and each
catalog component's namespace, listed in the constraint's parameters (ADR 0054).
_Avoid_: Platform project, infra namespace

#### From Data services

**Composition**:
The Crossplane composition that turns a claim into a composed database, its connection
Secret, its certificate and its status. Each environment has one, and each publishes
the same Secret schema and readiness contract.
_Avoid_: Template, manifest

**Database claim**:
An app's namespaced request for one PostgreSQL database, written in the application's
release. It names a connection Secret and a retention policy, and it names no provider.
_Avoid_: Database request, database resource, database object

**Reference app**:
The sample app in `apps/reference`, which shows the platform's database access: the
client, the password reference and the readiness check
([ADR 0024](data-services/decisions/0024-reference-app-database-access.md#decision)).
_Avoid_: Demo app, example app

**Retention label**:
The `platform.kore.dev/retention` label the composition puts on the composed database's
volumes, matching the claim's retention policy. Retained-data discovery reads it
([ADR 0020](data-services/decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)).
_Avoid_: Retention tag, retention annotation

#### From Local environment

**Local environment**:
The one k3d cluster, `kore-local`, that `kore local up` converges on a
developer's machine. It is reached through the local context and built from the
local overlay ([ADR 0076](local-environment/decisions/0076-k3d-replaces-minikube.md#decision)).
_Avoid_: Dev cluster, Minikube cluster

**Local overlay**:
The folder `infra/environments/local`: its environment file, the component
values and the SOPS documents the local environment reads. Its provider is `k3d`.
_Avoid_: Local config, dev values

**Profile**:
What a local environment keeps on the machine: its cluster and the state kept
for it. `kore local up` converges it from a fresh or an existing profile.
_Avoid_: Cluster state, dev state

**Host lease**:
The host file `~/.kore/locks/host-lease.lock`. `kore local up` and the live
integration specs take it before their environment lock, and `session spawn`
refuses a new writer while it is held
([ADR 0094](local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
_Avoid_: Host lock, machine lock

#### From Kore CLI

**Environment lock**:
The lock file a **Mutating action** holds for its environment, so mutations of
one environment run one at a time. A live holder is waited for and then named;
a lock whose owner is provably dead is recovered; a nested kore call run by the
holder passes through. Not a chart lock or the release lock, which pin
versions and digests.
_Avoid_: Mutex, lock (alone)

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
feature flagged, dark launched, branch by abstraction, or expand and contract.
A change that none of these fits declares `Safety pattern: none` with one
`Reason:` line instead; none is the lack of a pattern, not a sixth one, and
the judge matches it only for a revertable fix its own test proves
([ADR 0224](../decisions/0224-a-change-no-pattern-fits-declares-none-with-one-reason.md)).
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

#### Flags

**Feature flag**:
A flag that holds back a platform capability until it is proven live. It is
retired once it is on in every environment it applies to.
_Avoid_: Toggle, switch

**Environment flag**:
A flag that selects how one kind of environment is built, not a capability. It
stays a flag and is never retired.
_Avoid_: Feature flag, environment variable

**Harness flag**:
A flag for the delivery loop's own tooling. It is read where the loop runs, not
in the cluster.
_Avoid_: Platform flag

**Flag manifest**:
The one file that declares each flag's kind, the environments it applies to and
the flags it requires.
_Avoid_: Flag registry, flag list

**Proof run**:
A live run that turns one new flag on in an environment from the pull request
that carries it, using only release chart and image locks, to produce that
flag's outcome.
_Avoid_: Test run, canary

**Retirement**:
Deleting a feature flag, its off path and their tests once it has soaked.
_Avoid_: Cleanup, removal

#### App model

**Service**:
The deployed unit of an application: one name, one suborg, one set of components, one app record. A repository may hold several.
_Avoid_: App (informal only), microservice, workload

**Suborg**:
An organization one level below the tenant root. It is the namespace, quota and trust boundary of its services, the second label of their hostnames, and may be a short-lived sandbox that is torn down whole.
_Avoid_: Team, project, tenant

**Suborg namespace**:
The one namespace a suborg's services share, named exactly like the suborg and owned by the platform, never by Argo CD or a service.
_Avoid_: App namespace, service namespace

**App record**:
The pair of files in the Kore repository that describe one service: the spec file, which people review, and the release file, which only the platform writes.
_Avoid_: Registration, service manifest

**Grant**:
An entry in a service's spec that lets another named service in another suborg reach it. Without one, traffic between suborgs is denied.
_Avoid_: Allow rule, exception

#### Product lanes

**Capability**:
One thing the platform offers, said in user terms, such as "an operator
restores a database into a scratch copy". It climbs from decided to contract,
built behind a flag, proven and live.
_Avoid_: Feature, story

**Domain**:
A set of capabilities that share vocabulary, invariants and data, and change
together. It is found by grouping capabilities, never by folder, and it owns
the code it declares.
_Avoid_: Code domain, area, topic lane

**Dormant domain**:
A domain with no open work. It has a charter, capabilities, a glossary and
ADRs, but no lane until work arrives.
_Avoid_: Inactive domain, legacy area

**Domain product**:
The lane that builds one domain. It is the domain, with its own backlog,
researcher, challenger, judge and workers.
_Avoid_: Topic lane, team

**Cross-domain product**:
A lane that owns a result needing several domains. It owns only the
integration: the end-to-end contract, the glue, the end-to-end live proof and
the activation. It asks domains for capabilities and never changes their code.
_Avoid_: Epic, integration team

**Charter**:
A domain's statement of what it offers and refuses, its invariants and the
code it owns.
_Avoid_: Mission, README

**Context map**:
The list of domains and cross-domain products, how they depend on each other,
the terms they share and the terms that mean different things in different
domains.
_Avoid_: Domain map, architecture diagram

**Platform-wide ADR**:
An ADR that sets a rule for how the whole repository or factory works, or binds
many domains. It stays at the root; every other ADR lives with its domain.
_Avoid_: Global ADR, shared ADR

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
never gate a commit. They gate a merge only for a change to the commit
hooks, and a failing one stops a release.
_Avoid_: Script test, wiring test, bundle test

**Live test**:
A test that creates, changes or destroys a cluster. It runs only when asked.
_Avoid_: Integration test, live spec, e2e test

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

## Terms with two meanings

Each word below means different things in different domains. Read it in the
sense of the domain you are in; each domain keeps its own meaning, and none of
these is a recommended merge.

- **Domain:** a group of capabilities (product lanes, shared); the bought
  domain names are served under (Names and certificates, _platform domain_ and
  _foreign domain_); a group of code units inside one tool (_code domain_,
  shared).
- **Soak:** the time a release stays active before a contract step may follow
  (Platform releases, _soak_); the time a flag stays on everywhere before it
  may retire (Evidence and activation, _flag soak_); the time a rollout must
  hold its criteria (App flags, _soak window_); the time a last-used release
  must have run before a contract release (Database change safety, _soak
  window_).
- **Release:** a catalog component, the release the catalog declares and the
  engine installs (Catalog engine, _component_); a platform release, a version
  tag of this repository (Platform releases, _platform release_); an app's
  release, as in Database change safety's _contract release_ and _last-used
  release_.
- **Resume:** the engine's resume of a partial run (Catalog engine, _resume_,
  ADR 0063); an interrupted operation the Kore CLI keeps in its journal (Kore
  CLI).
- **Rollout:** how an app flag is exposed, with its criteria (App flags,
  _rollout_); a run that brings an environment to a release (Platform releases,
  _rollout run_); the Kubernetes rollout of a workload's pods (Kore CLI,
  _rollout feasibility_; Database change safety, _N-1 check_, which names a
  failed rollout's old pods).
- **Contract:** the render-only step of a capability's chain (Factory delivery
  loop, _shape_); a schema change that removes what an earlier release stopped
  using (Database change safety, _contract migration_ and _contract release_).
- **Outcome:** the observed result that closes an idea. Outcomes are Factory
  delivery loop's (ADR 0079); what a verification outcome proves is Evidence
  and activation's, such as one activation window's verdict for an app flag
  (_app flag outcome_).
- **Window:** the time a host may take its one outage (Host and node,
  _maintenance window_); the period the platform reads an app flag's evidence
  (Evidence and activation, _activation window_).
- **Tier:** the model and effort a role runs at (Factory delivery loop); a data
  service's tenancy level (Data services, ADR 0048).
- **Gateway:** the internal or external ingress Gateway (Name serving); the
  central OpenTelemetry Collector that receives OTLP (Telemetry, ADR 0019).
- **Candidate:** an image digest built and signed but not yet deployed
  (Images and App release pipeline); the ruleset that audit rules sync into
  before promotion (Factory delivery loop, ADR 0090).
- **Claim:** a component's claim on CRD groups, and the claims that bind later
  (Catalog engine, _claim_, ADRs 0057 and 0086); an app's request for one
  PostgreSQL database (Data services, _database claim_, the
  [shared term](#shared-domain-terms)).
- **Flag:** a command-line option such as `--json` (Kore CLI, _command-line
  flag_); a feature, environment or harness flag everywhere else
  ([shared terms](#shared-terms)).
- **Lock:** the environment lock a mutation holds, the
  [shared term](#shared-domain-terms) of the Kore CLI and Local environment,
  against a file of pinned versions or digests (Platform releases, _chart lock_,
  _main chart lock_, _release chart lock_; Images, _release lock_).
- **Activation:** the label bootstrap puts on an application namespace (Admission
  policy, _namespace activation_); turning one flag on in one named environment
  (Evidence and activation, _activation_).
- **Application:** the Argo CD Application that binds one release to its chart
  digest (Operator portal and GitOps, _Argo CD Application_); an app and its
  service or repository, in the app model's sense (App model, _app record_,
  _app repository_).
- **Enrollment:** putting a namespace or pod in the ambient mesh with its label
  (Mesh and network security, _mesh enrollment_); Images' inclusion label for
  Policy Controller image admission (ADR 0056), which is not mesh enrollment.
- **Freshness:** whether old proof still fits a candidate (Evidence and
  activation, _evidence freshness_); a backup's last-success record (Data
  protection and recovery, _freshness record_).
- **Group:** the label `group=<name>` that `session spawn` sets on a session
  started as part of a pair (Factory delivery loop, _group_); a realm group that
  mirrors one organization in Keycloak (Identity and access, _realm group_).
- **Identity:** a workload's SPIFFE identity on a mutual TLS connection (Mesh
  and network security, _peer identity_); an age key that decrypts only the
  canary database's backups (Data protection and recovery, _drill-only
  identity_); a workload's principal, the SPIFFE identity an Istio policy
  names (Identity and access, _principal_).
- **Manifest:** the record beside an export or a backup (Data protection and
  recovery, _manifest_); the flag manifest (shared) and an app's `flags.yaml`
  (App flags, _app flags manifest_); the readiness manifest (Catalog engine,
  _readiness manifest_); and a rendered Kubernetes manifest.
- **Host:** the machine the platform runs on: the rented server (Host and node,
  _host_, _host playbook_), and the developer's machine in Local environment
  (_host lease_, _host port mapping_); against a served hostname, the name a
  service is reached at (Name serving, _default host_, _hostname owner_).
- **Handover:** a message from a cheap session to the stronger one that passes
  on a case (Factory delivery loop, _handover_); the one-time
  move of a configuration release from Helm to Argo CD (Portal, _configuration
  handover_).

## What reaches the owner from this map

Nothing blocks. No dormant domain claims code or a capability one of the 16
owns. The Environment lock and Cluster lock pair named one lock file; the shared
term Environment lock now defines it and Cluster lock is avoided, so no term
merge goes to the owner from this map. If a challenger or
a charter finds such a claim, or recommends merging two definitions, that
question goes to the owner as an ADR 0191 brief. The same holds if Platform
releases later asks to absorb the catalog engine: that moves a capability into
one of the 16, so it reaches the owner as a brief.
