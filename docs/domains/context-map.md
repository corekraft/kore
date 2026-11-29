---
status: active
summary: The domains and cross-domain products of plan 18, each with its slug and open items, the dormant domains, who files capability requests against whom, shared terms, homonym pairs, and the files the platform owner holds.
last-verified: 2026-11-29
owner: platform
owns:
  [
    "AGENTS.md",
    "README.md",
    "GLOSSARY.md",
    "CHANGELOG.md",
    ".gitattributes",
    ".gitignore",
    ".mise.toml",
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
defined in the [root glossary](../../GLOSSARY.md#product-lanes).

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
| evidence-activation | domain       | Evidence and activation          | #1524, #1530, #1562, #2022, #1989, #2023                                                                              |
| data-protection     | domain       | Data protection and recovery     | #1644, #1647, #1649, #1650, #1652, #1654, #1655, #1657, #1658, #1659, #1660, #1663, #1664, #1665, #1670, #1671, #2115 |
| name-serving        | domain       | Name serving                     | #1626, #1634, #1636, #1642, #1646, #1653, #1673, #1675                                                                |
| names-certificates  | domain       | Names and certificates           | #1622, #1623, #1624, #1625, #1640, #1645, #1678                                                                       |
| signals-alerts      | domain       | Signals and alerts               | #1516                                                                                                                 |
| factory             | domain       | Factory delivery loop            | #1988, #2019, #2020, #2021, #1978, #2100, #2101, #2102, #2103, #2104, #2105, #2106, #2107, #2108                      |
| mesh-security       | domain       | Mesh and network security        | none                                                                                                                  |
| telemetry           | dormant      | Telemetry                        | none                                                                                                                  |
| identity            | dormant      | Identity and access              | none                                                                                                                  |
| policy              | dormant      | Admission policy                 | none                                                                                                                  |
| portal              | dormant      | Operator portal and GitOps       | none                                                                                                                  |
| data-services       | dormant      | Data services                    | none                                                                                                                  |
| local-environment   | dormant      | Local environment                | none                                                                                                                  |
| cli                 | dormant      | Kore CLI                         | none                                                                                                                  |
| ship-an-app         | cross-domain | Ship an app from push to flag-on | #1588, #1580, #1581, #1534                                                                                            |
| suborg-sandbox      | cross-domain | A suborg is a safe sandbox       | #1559, #1603                                                                                                          |
| host-maintenance    | cross-domain | Host maintenance with no hand    | #1545, #1539                                                                                                          |
| rebuild-the-box     | cross-domain | Rebuild the box                  | #1662, #1672                                                                                                          |
| names-on-vps        | cross-domain | Names serve on vps               | #1648, #1651                                                                                                          |
| none                | none         | No product yet                   | #1566, #1546                                                                                                          |

<!-- products:end -->

### How the items were placed

- Each item sits in the row plan 18's map gives it. Domain 11's range
  "1644–1665" is resolved to the open issues in it that no other row claims:
  #1645 is Names and certificates', #1646 and #1653 Name serving's, #1648 and
  #1651 Names serve on vps', #1661 Images' and #1662 Rebuild the box's.
- Items the map names outside its rows: #1605 spans Secrets and Database change
  safety and sits with Secrets, whose OpenBao it moves the credential into;
  #1978 and the `retro`-labelled tracking issues #2100 to #2108 go to
  Factory delivery loop (grilling Q9); #1501 goes to Host and node, which owns
  the one maintenance window.
- #2115, the owner's purchases, sits with Data protection and recovery: the
  map's only unfiled capability it blocks is the off-host backup target. It
  stays a `shape:decision` item and also blocks Names and certificates.
- #1566 and #1546 carry `product-none` with a reason, a temporary audit
  finding; the labelling pass (#2285) gives each a product once one is clear.
- #1501 and #1585 close as decided (one maintenance window owned by Host and
  node; #1585 duplicates #1524). They stay listed until #2285 closes them.
- Items the map names that have since closed are left out: #1556, #1540,
  #2118, #2055 and #1502. The map's pull requests are merged: #2123 (Factory
  delivery loop), #2126 and #2127 (Mesh and network security).
- Spanning tickets sit in one row here and are split by #2303, #2304 and
  #2305: the original stays as the integration ticket, and each domain's part
  becomes a capability request that blocks it.
- Open issues the map does not name are placed by the labelling pass (#2285),
  script first and then by each domain researcher. Specs and plan rollups get
  no label.

## Domain products

The 16 domains the owner settled. Each has one lane. Capabilities in short come
from the map; each charter states them in full.

| Slug                | Capabilities, in short                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| images              | Signed, attested candidates; admission by signer at a SHA; vps registry refilled by digest                |
| app-release         | Candidate to bump PR with no human; checklist merge; automatic revert; reverts before bumps               |
| app-flags           | Per-app flag state mounted into the pod                                                                   |
| golden-path         | BFF and static frontend read flags; a signed-in BFF scales                                                |
| database-change     | Shadow-rehearsed migrations; recorded break-glass; contract only after soak and a fresh backup            |
| suborgs             | Services per suborg; no data loss on delete; sandbox teardown; declared egress                            |
| secrets             | OpenBao per suborg; scoped, rotated secrets; values off argv and disk; token rotation reaches its users   |
| host-node           | Eviction before OOM; windowed k3s upgrades; rehearsal k3s; one port table; host backup target; the window |
| platform-releases   | Measured memory sizing; one rollback owner per release                                                    |
| evidence-activation | Outcomes, clearances with provenance, activation windows, flag governance and retirement                  |
| data-protection     | Daily backup, restore, scratch clone, OpenBao snapshot, ledger copy, restorable proof                     |
| name-serving        | Gateways and listeners per suborg; served from the record; hostname ownership                             |
| names-certificates  | Internal zone on the tailnet; ACME DNS-01 and HTTP-01; public records; registration expiry                |
| signals-alerts      | Disk and volume alerts; the single notify-only alert path and its contract                                |
| factory             | Spawn with guards; fixed advisor handoff; merge on the principles verdict; writer token limit             |
| mesh-security       | Ambient enrollment; inbound capture and its bypass trade-offs                                             |

## Dormant domains

A dormant domain has accepted ADRs but no item in the owner's map, so it has no
lane. It still gets a charter with `owns:`, a capability list and a glossary,
so that every ADR and every file has a home. Its first ranked item gives it a
lane.

These seven were found by grouping the capabilities that the ADRs decide and
the code implements, never by folder. An ADR named below is evidence for the
grouping, not its classification: the classification list (#2314) places
every ADR. None of the seven claims code or a capability one of the 16 owns.
Where a dormant domain meets one of the 16, the line below says which side owns
what.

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
- Open work outside the map: OBI (#1129, #1134 to #1137) and Weaver (#1172,
  #1179 to #1182), all paused.

### Identity and access (`identity`)

People sign in through the platform's Keycloak, and workloads are identified
by mesh principals and authorized by native policy, then by the OPA
authorizer on request context.

- Evidence: ADRs 0007, 0014, 0018, 0040, 0066, 0113.
- Next to the 16: Mesh and network security carries the peer identity that
  identity consumes (ADR 0066). The golden-path kit's signed-in BFF (#1841)
  uses sign-in; it does not own it.
- Open work outside the map: OpenFGA (#1130, #1138 to #1143), paused.

### Admission policy (`policy`)

Cluster-wide Gatekeeper constraints start in audit and move to deny only from
recorded zero-violation evidence, and the application admission gate opens
only when the platform generation is ready.

- Evidence: ADRs 0004, 0017, 0054, 0059 (constraint promotion), 0067, 0072.
- Next to the 16: each domain owns its own constraints and policies. Images
  owns image admission (ADRs 0005, 0028, 0032, 0073, 0181, 0185); Name serving
  owns the hostname constraint (#1642). Policy owns the engine, the
  audit-first promotion procedure, the shared workload defaults and the gate.
- Open work outside the map: #2004, untriaged.

### Operator portal and GitOps (`portal`)

Operators see services in Backstage, and Argo CD syncs the configuration phase
and service workloads from git.

- Evidence: ADRs 0041, 0043, 0111, 0180.
- Next to the 16: App release pipeline drives app delivery through the Argo CD
  Applications it watches (#1577); Platform releases owns the rule that an
  Argo CD-owned release never rolls back through Helm (#1541, #2122). Portal
  owns running Argo CD and Backstage, not those rules. Identity provides the
  portal's sign-in.
- Open work outside the map: #2037 (Backstage after a Keycloak upgrade) and
  #1358, paused.

### Data services (`data-services`)

An app claims a PostgreSQL database through a platform API and gets a fixed
connection Secret; later tiers add document, key-value, Kafka and object
stores.

- Evidence: ADRs 0008, 0020, 0023, 0024, 0048, 0049, 0137, 0139.
- Next to the 16: Database change safety owns migrations against the database
  (ADR 0171); Data protection and recovery owns its backups and restores (ADRs
  0029, 0155); Suborg tenancy owns the Organization and Service APIs (ADRs
  0115, 0165); Name serving owns the Gateway listener database routes attach to
  (ADR 0136).
- Open work outside the map: none.

### Local environment (`local-environment`)

A developer brings the whole platform up on one machine with `kore local up`,
resumes it, shares one cluster across worktrees and tears it down.

- Evidence: ADRs 0060 (superseded), 0065, 0076, 0085, 0094, 0131, 0145.
- Next to the 16: Images owns local signing and publishing into k3d (ADRs
  0015, 0083, 0084, 0087); Names and certificates owns `kore.internal`, the
  platform DNS and the local CA (ADRs 0013, 0132, 0135, 0175, 0176); Evidence
  and activation owns what a local proof clears (ADR 0188).
- Open work outside the map: #2052, untriaged.

### Kore CLI (`cli`)

An operator runs one `kore` command that coordinates upstream tools, with
structured output, pinned contexts, consent before destruction, validation
before any mutation and actionable errors.

- Evidence: ADRs 0001, 0002, 0012, 0021, 0036.
- Next to the 16: each domain owns its own commands; the CLI owns the command
  table, output, contexts, the injectable runner, journals and locks. The
  catalog convergence engine (releases in catalog order, readiness that drives
  wait and status, fail-fast diagnosis, resume; ADRs 0011, 0016, 0035, 0063,
  0086, 0089) shares its vocabulary and data with Platform releases, so the
  Platform releases charter (#2295) is asked to take it. If it declines, the
  engine comes back to this map as a dormant domain of its own.
- Open work outside the map: none.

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
| names-on-vps     | Internal and public names served end to end                               | host-node, name-serving, names-certificates                                                        | `tools/*/integration/contracts/names-on-vps/**`     |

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

| Product             | Files capability requests against                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| ship-an-app         | images, app-release, app-flags, golden-path, database-change, evidence-activation, data-protection |
| suborg-sandbox      | images, suborgs, secrets, name-serving                                                             |
| host-maintenance    | host-node, platform-releases                                                                       |
| rebuild-the-box     | images, host-node, data-protection                                                                 |
| names-on-vps        | host-node, name-serving, names-certificates                                                        |
| app-release         | images (#1565), app-flags (#1578), database-change (ADR 0171), portal (#1577)                      |
| golden-path         | app-flags (#1572, #1573), identity (#1841), telemetry (ADR 0046), data-services (ADR 0024)         |
| database-change     | data-protection (#1579), data-services (ADR 0171), secrets (#1605)                                 |
| suborgs             | secrets (ADR 0167), name-serving (#1634), images (ADR 0181), mesh-security (#1583)                 |
| secrets             | host-node (ADR 0168)                                                                               |
| platform-releases   | host-node (ADR 0152), portal (#1541, #2122)                                                        |
| evidence-activation | app-flags (#1524), signals-alerts (#1530), telemetry (the evidence set)                            |
| data-protection     | host-node (#1668), secrets (#1659), signals-alerts (#1665), data-services (ADR 0155)               |
| name-serving        | names-certificates (#1634, #1636), host-node (#1628)                                               |
| names-certificates  | secrets (#1998), signals-alerts (#1622)                                                            |
| signals-alerts      | mesh-security (owner decision), telemetry (the signals alerts read)                                |
| telemetry           | mesh-security (ADR 0062)                                                                           |
| identity            | mesh-security (ADR 0066)                                                                           |
| portal              | identity (ADR 0180)                                                                                |
| data-services       | name-serving (ADR 0139)                                                                            |
| local-environment   | images (ADR 0015), names-certificates (ADR 0132), cli                                              |

App flags, Host and node, Factory delivery loop, Mesh and network security,
Admission policy and the Kore CLI file no requests yet.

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
- **What it owns:** AGENTS.md, the root README, glossary and changelog, root
  configuration, the npm lockfiles, `docs/index.md`, the vision, this map,
  `infra/plans/` and `docs/decisions/`, where platform-wide ADRs stay after
  each domain's ADRs move out. The release lock
  `infra/catalog/images.lock.json` is not a dependency lockfile; Images'
  charter places it.
- **How its files change:** only with the principles review, and
  [ADR 0120](../decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)'s
  reserved list still routes to the owner.
- **Handing a file to a domain:** a charter that needs one of these files (for
  example `.sops.yaml` for Secrets) asks for it before its charter merges; once
  both have merged, moving it is a change of resource owner and goes to the
  owner as a brief.

## Shared terms

A term with one meaning in every domain is defined once and every domain
glossary links to it. Until the glossary split, those definitions stay in the
root glossary, which becomes this map's term index; each domain's move pull
request brings its shared terms here (#2314). The shared terms today:

- **Product lanes:** capability, domain, dormant domain, domain product,
  cross-domain product, charter, context map, platform-wide ADR
  ([glossary](../../GLOSSARY.md#product-lanes)), and code domain
  ([glossary](../../GLOSSARY.md#testing)).
- **Delivery loop:** ADR, idea, outcome, safety pattern, two-way door, one-way
  door, decision brief, default on silence, owner inbox
  ([glossary](../../GLOSSARY.md#delivery-loop)).
- **Flags:** feature flag, environment flag, harness flag, flag manifest, proof
  run, retirement ([glossary](../../GLOSSARY.md#flags-and-production)).
- **Work graph:** shape, needed-to-build edge, needed-to-prove edge, hot-file
  edge, contract test, merge queue
  ([glossary](../../GLOSSARY.md#work-graph)).
- **App model:** service, suborg, suborg namespace, app record, grant
  ([glossary](../../GLOSSARY.md#app-model)).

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
  hold its criteria (App flags and App release pipeline, _soak window_).
- **Rollout:** how an app flag is exposed, with its criteria (App flags,
  _rollout_); a run that brings an environment to a release (Platform releases,
  _rollout run_).
- **Contract:** the render-only step of a capability's chain (Factory delivery
  loop, _shape_); a schema change that removes what an earlier release stopped
  using (Database change safety, _contract migration_ and _contract release_).
- **Outcome:** the observed result that closes an idea (Factory delivery loop);
  one activation window's verdict for an app flag (Evidence and activation,
  _app flag outcome_).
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

## What reaches the owner from this map

Nothing, as written. No dormant domain claims code or a capability one of the
16 owns, and no term merge is recommended. If a challenger or a charter finds
such a claim, or recommends merging two definitions, that question goes to the
owner as an ADR 0191 brief and this map waits on it.
