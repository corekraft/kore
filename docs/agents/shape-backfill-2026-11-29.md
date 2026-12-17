# Shape labels and Files sections on open tickets (issue #2353)

Record of the backfill issue #2353 asked for. Every covered open ticket carries exactly one `shape:*` label and a `## Files` section ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md), [issue tracker guide](issue-tracker.md#shape-labels-and-the-files-section)). Sections and labels that existed already were left as they were.

## Rules applied

- **Shape.** A ticket whose body states a `**Shape:**` line gets that shape. Otherwise the shape is the step the ticket is: `shape:decision` for an owner choice, `shape:contract` for an ADR or schema, `shape:impl` for a flagged build, `shape:live-proof` for one live run, `shape:activation` for turning a flag on, and `shape:dev-tooling` for harness, skills, docs, CI or tracker work with no cluster change.
- **Files.** The section lists the paths the body names, or the directory the ticket would change, and reads `none in the repo` where no repository file changes. A section is added before `## Edges` when the body has one, else at the end.
- **Never changed:** `product-*`, the triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`) and `paused`.
- **Exempt, not covered:** the sub-issues of #2154 (their own plan), spec parents (`spec`, their own convention), idea mirrors (body rendered by `harness idea sync`, [Ideas and outcomes are markdown records mirrored to issues](../domains/factory/decisions/0079-idea-and-outcome-records.md)), and the concept rollups and grilling sources below.
- The legacy `live-proof` label is not a shape and stays where it is.

## Counts

All counts are taken from GitHub, not from earlier notes.

- **Snapshot (T0)**, the `gh issue list --state open` the first run used, written at 2026-11-29T15:46:52.524Z: 360 open.
- **Recount (T1)**, taken for this record at 2026-11-29T16:44:22.849Z: 361 open.
- **Opened since T0** (5): #2509, #2512, #2514, #2517, #2518.
- **Closed since T0** (4): #2199, #2234, #2288, #2291. Of these, #2199, #2288, #2291 had been changed by this run before they closed; they are outside the count at T1, which is why the changed total is lower than the snapshot plan. #2234 was not changed by this run.

Equation at T1: open 361 − #2154 sub-issues open 23 − spec parents 37 − idea mirrors 8 − exempt concept rollups and grilling sources 14 = **279 covered**. The table below has 279 rows, one per covered ticket. The classes are disjoint (overlaps: {"subAndSpec":0,"specAndIdea":0,"exemptAndSpecOrIdea":0,"exemptAndSub":0}).

Of the 279 covered tickets, 255 were changed by this run and 24 were already compliant or were opened since the snapshot and compliant when counted. Every covered ticket has exactly one shape label and a `## Files` section: checked at T1, none missing.

## Exempt, not covered (14)

The advisor ruling on #2353 (comment 7258781912) exempts concept rollups and grilling sources as a category, like spec parents. The ruling's text says "the 9" but names ten issues; the category covers 14 in all:

- Concept rollups and grilling sources named in the ruling: #994, #1021, #1479, #1480, #1481, #1482, #1483, #1484, #1485, #1486.
- Grilling sources filed for a grilling session, in the same category: #1122, #1146, #1171, #1221.
- #1483 carries no `concept` label; it is exempt as a grilling source, and the label is not added.

Their backfilled `shape:decision` labels and `## Files` sections were reverted, and their bodies are as they were.

## Covered tickets (279)

| Issue | Shape label       | Files section | Backfill action                                 | Title                                                                                                |
| ----- | ----------------- | ------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| #225  | shape:live-proof  | yes           | shape label and Files section added             | Live proof of the closed loop                                                                        |
| #626  | shape:dev-tooling | yes           | shape label and Files section added             | Record the host-pressure baseline in plan 12                                                         |
| #1016 | shape:dev-tooling | yes           | shape label and Files section added             | Cut the main session's cost: a Haiku tick that compacts early and keeps its state in a file          |
| #1020 | shape:dev-tooling | yes           | shape label and Files section added             | Record the writer-tier window's result as the idea's outcome for the owner's decision                |
| #1133 | shape:live-proof  | yes           | shape label and Files section added             | Decide kube-burner or a kubectl script for a pod-startup figure, then run it live once               |
| #1134 | shape:contract    | yes           | shape label and Files section added             | Check the unverified OBI facts and write the OBI ADR                                                 |
| #1135 | shape:impl        | yes           | shape label and Files section added             | Add the pinned OBI DaemonSet behind the obi flag, off, with a narrow exemption                       |
| #1136 | shape:impl        | yes           | shape label and Files section added             | Make the Collector overwrite OBI attributes and prove tenants stay apart                             |
| #1137 | shape:live-proof  | yes           | shape label and Files section added             | Run OBI live once and record the footprint verdict                                                   |
| #1138 | shape:contract    | yes           | shape label and Files section added             | Write the OpenFGA ADR                                                                                |
| #1139 | shape:dev-tooling | yes           | shape label and Files section added             | Pin OpenFGA and run its model test in CI                                                             |
| #1140 | shape:impl        | yes           | shape label and Files section added             | Write OpenFGA tuples from the Organization resources with one derived writer                         |
| #1141 | shape:impl        | yes           | shape label and Files section added             | Add the OpenFGA service and its CloudNativePG database behind a flag, off                            |
| #1142 | shape:impl        | yes           | shape label and Files section added             | Back the Backstage permission policy with OpenFGA                                                    |
| #1143 | shape:live-proof  | yes           | shape label and Files section added             | Prove an organization admin sees only their own tree, live, once                                     |
| #1144 | shape:impl        | yes           | shape label and Files section added             | Give the golden-path BFF a first endpoint and an OpenAPI file                                        |
| #1145 | shape:dev-tooling | yes           | shape label and Files section added             | Run Microcks contract tests in CI against the BFF                                                    |
| #1152 | shape:contract    | yes           | shape label and Files section added             | Compare osv-scanner with Grype for image scanning and write the image SBOM and scanning ADR          |
| #1153 | shape:dev-tooling | yes           | shape label and Files section added             | Attach a Syft SBOM as a cosign attestation to each Kore-built image in the release workflow          |
| #1154 | shape:dev-tooling | yes           | shape label and Files section added             | Report vulnerabilities in the locked images on a schedule, in audit mode                             |
| #1155 | shape:contract    | yes           | shape label and Files section added             | Record policy-controller attestation support and the SBOM predicate type as an addendum to the scann |
| #1156 | shape:impl        | yes           | shape label and Files section added             | Add a warn-mode SBOM attestation policy for Kore-built images behind its own flag                    |
| #1157 | shape:live-proof  | yes           | shape label and Files section added             | Run the warn-mode attestation policy live once and record the outcome                                |
| #1158 | shape:contract    | yes           | shape label and Files section added             | Confirm Sloth's licence and promtool check and write the SLO alert rules ADR                         |
| #1159 | shape:dev-tooling | yes           | shape label and Files section added             | Promtool-test the existing service alert rules from a rendered file                                  |
| #1160 | shape:contract    | yes           | shape label and Files section added             | Add an optional SLO field to the Service                                                             |
| #1161 | shape:impl        | yes           | shape label and Files section added             | Generate SLO burn-rate rules with the pinned Sloth CLI into the service rules file                   |
| #1162 | shape:live-proof  | yes           | shape label and Files section added             | Run the generated SLO rules live once and record the outcome                                         |
| #1163 | shape:contract    | yes           | shape label and Files section added             | Write the Kargo ADR once the reopen trigger holds                                                    |
| #1179 | shape:dev-tooling | yes           | shape label and Files section added             | Pin Weaver and record its open facts in the compatibility record                                     |
| #1180 | shape:dev-tooling | yes           | shape label and Files section added             | Check a captured OTLP file against a vendored registry with Weaver, audit-only                       |
| #1181 | shape:dev-tooling | yes           | shape label and Files section added             | Capture the BFF's idle telemetry in an opt-in Docker run and record the first Weaver baseline        |
| #1182 | shape:dev-tooling | yes           | shape label and Files section added             | Extend the Weaver capture to the BFF's HTTP server spans                                             |
| #1187 | shape:dev-tooling | yes           | shape label and Files section added             | Lint every GitHub workflow with actionlint, not a fixed list                                         |
| #1237 | shape:impl        | yes           | shape label and Files section added             | Add the service-probes chart with a pinned Blackbox Exporter behind the service-probes flag          |
| #1238 | shape:live-proof  | yes           | shape label and Files section added             | Prove NetworkPolicy enforcement and the mesh pair live with throwaway namespaces                     |
| #1240 | shape:contract    | yes           | shape label and Files section added             | Write the Service API ownership-map ADR and point plan 15 Then at it                                 |
| #1241 | shape:contract    | yes           | shape label and Files section added             | Write the ADR implementing [Isolate tenants by namespace in one shared cluster](../domains/suborgs/decisions/0037-tenant-isolation-by-namespace.md) isolation per tenant namespace and the Crossplane grant          |
| #1242 | shape:impl        | yes           | shape label and Files section added             | Derive the Service host once for the composition and the delivery ApplicationSet                     |
| #1243 | shape:impl        | yes           | shape label and Files section added             | Declare a probe target per registered Service in the service-probes chart                            |
| #1244 | shape:live-proof  | yes           | shape label and Files section added             | Run the probes live through the Gateway, record the outcome and the footprint verdict                |
| #1245 | shape:impl        | yes           | shape label and Files section added             | Add the notify-only probe-failure alert rule                                                         |
| #1246 | shape:impl        | yes           | shape label and Files section added             | Create default-deny policies and the Crossplane grant behind the tenant-network-isolation flag       |
| #1247 | shape:impl        | yes           | shape label and Files section added             | Add the platform allows behind the tenant-network-isolation flag                                     |
| #1248 | shape:live-proof  | yes           | shape label and Files section added             | Run the negative test between two Service namespaces live and record the outcome                     |
| #1358 | shape:live-proof  | yes           | shape label and Files section added             | Prove Backstage and Keycloak by name once the portal runs                                            |
| #1404 | shape:impl        | yes           | shape label and Files section added             | Deliver kore onto the vps environment                                                                |
| #1493 | shape:dev-tooling | yes           | shape label and Files section added             | The flag audit reports every true vps flag with no live-run outcome, and a guardrail request asks to |
| #1500 | shape:impl        | yes           | shape label and Files section added             | k3s upgrades run only inside a maintenance window held as repository data, one minor at a time, afte |
| #1504 | shape:activation  | yes           | shape label and Files section added             | Prove and activate every applicable vps flag, one per run, in prerequisite order                     |
| #1506 | shape:impl        | yes           | shape label and Files section added             | A rehearsal k3s runs in an Incus VM from the same role, built only while rehearsing                  |
| #1516 | shape:impl        | yes           | shape label and Files section added             | Alert on node disk and volume fill, notify-only, and expose free disk as a series                    |
| #1524 | shape:dev-tooling | yes           | shape label and Files section added             | Turn an app flag on from an activation window, by a git change                                       |
| #1530 | shape:dev-tooling | yes           | shape label and Files section added             | Tell the owner when an activation window fails or is inconclusive                                    |
| #1534 | shape:live-proof  | yes           | shape label and Files section added             | Prove an app flag activates from platform evidence on vps                                            |
| #1537 | shape:impl        | yes           | shape label and Files section added             | Write kubelet reserved and eviction values and graceful shutdown into the k3s config                 |
| #1538 | shape:impl        | yes           | shape label and Files section added             | Set the agents VM's Incus OOM priority and read where the pods' cgroup sits                          |
| #1539 | shape:impl        | yes           | shape label and Files section added             | Add the kernel reboot playbook with its window                                                       |
| #1541 | shape:impl        | yes           | shape label and Files section added             | Refuse a Helm rollback of a release Argo CD owns                                                     |
| #1542 | shape:live-proof  | yes           | shape label and Files section added             | Measure kubelet reserves, platform pod requests and the VM fit on kore-vps (live)                    |
| #1544 | shape:live-proof  | yes           | shape label and Files section added             | Live drill: restart k3s in place under the probe                                                     |
| #1545 | shape:live-proof  | yes           | shape label and Files section added             | Live drill: cold boot to every release Ready with no hand                                            |
| #1546 | shape:dev-tooling | yes           | shape label and Files section added             | Number and index the three drafted ADRs and correct [Autoscale on metrics-server first, then KEDA](../domains/golden-path/decisions/0047-autoscaling-metrics-server-then-keda.md) and plan 15                             |
| #1554 | shape:impl        | yes           | shape label and Files section added             | Deliver services from the per-environment records into their suborg namespaces                       |
| #1557 | shape:impl        | yes           | shape label and Files section added             | Make record deletion and suborg removal safe                                                         |
| #1559 | shape:live-proof  | yes           | shape label and Files section added             | Write the live proof for suborg isolation on vps                                                     |
| #1562 | shape:impl        | yes           | shape label and Files section added             | Prove an app flag in a preview app inside prod before its real namespace                             |
| #1565 | shape:dev-tooling | yes           | shape label and Files section added             | Platform workflow: build, evaluate, sign and attest an app's images                                  |
| #1566 | shape:decision    | yes           | shape label and Files section added             | Spike: choose how an app reads its own outcomes, read-only                                           |
| #1567 | shape:live-proof  | yes           | shape label and Files section added             | Signer-claim proof: the platform workflow identity at a SHA, verified on a throwaway repository      |
| #1568 | shape:impl        | yes           | shape label and Files section added             | Trust list accepts exact SHA subjects and the image policy verifies attestations, behind a flag      |
| #1571 | shape:impl        | yes           | shape label and Files section added             | Per-app flag state and the mounted flags ConfigMap                                                   |
| #1572 | shape:impl        | yes           | shape label and Files section added             | Kotlin BFF template reads flags from the mounted file                                                |
| #1573 | shape:impl        | yes           | shape label and Files section added             | Static frontend template reads flags through its BFF                                                 |
| #1575 | shape:impl        | yes           | shape label and Files section added             | Delivery pass: discover, verify and copy a candidate, then open the bump PR                          |
| #1576 | shape:impl        | yes           | shape label and Files section added             | Delivery pass: bump checklist and merge through the judge                                            |
| #1577 | shape:impl        | yes           | shape label and Files section added             | Delivery pass: watch the Application, revert an unhealthy bump and keep the rejected list            |
| #1578 | shape:impl        | yes           | shape label and Files section added             | Per-app queue and flag state PRs, with a flag off and a revert going first                           |
| #1579 | shape:impl        | yes           | shape label and Files section added             | Contract release gate: last-used release, soak and backup precondition                               |
| #1580 | shape:live-proof  | yes           | shape label and Files section added             | Local dark launch: app-delivery proven end to end on a fixture app repository                        |
| #1581 | shape:live-proof  | yes           | shape label and Files section added             | vps run: one real app repository through every stage with app-delivery on                            |
| #1582 | shape:impl        | yes           | shape label and Files section added             | Tear a sandbox suborg down whole, leaving nothing behind                                             |
| #1583 | shape:impl        | yes           | shape label and Files section added             | Let an app declare its egress and have the platform enforce it                                       |
| #1586 | shape:impl        | yes           | shape label and Files section added             | Shadow migration before the real migration                                                           |
| #1587 | shape:impl        | yes           | shape label and Files section added             | Break-glass bypass of the shadow migration, recorded and owner-visible                               |
| #1588 | shape:dev-tooling | yes           | shape label and Files section added             | Revise AGENTS.md, [Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md), [The judge approves a pull request through its own tool before it merges](../domains/factory/decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md) and [The controller reaches a managed registry through a forward over the tailnet](../domains/images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md) for the owner's delivery decisions                 |
| #1594 | shape:decision    | yes           | shape label and Files section added             | Prove how a new suborg gets its OpenBao access with no OpenBao change                                |
| #1595 | shape:impl        | yes           | shape label and Files section added             | Switch platform-secrets to OpenBao on vps through a provider value behind a dark flag                |
| #1597 | shape:impl        | yes           | shape label and Files section added             | Size the bootstrap and core platform pods: memory request equal to limit                             |
| #1599 | shape:impl        | yes           | shape label and Files section added             | Give each service its secrets: names in the spec, a path per service, a guard rule and rotation      |
| #1600 | shape:impl        | yes           | shape label and Files section added             | Size the configuration-phase platform pods: memory request equal to limit                            |
| #1601 | shape:impl        | yes           | shape label and Files section added             | Enter a secret value through a command that reads only stdin                                         |
| #1602 | shape:impl        | yes           | shape label and Files section added             | Size the observability platform pods: memory request equal to limit                                  |
| #1603 | shape:live-proof  | yes           | shape label and Files section added             | Write the live proof for the OpenBao store, the seal and the role split on vps                       |
| #1605 | shape:impl        | yes           | shape label and Files section added             | Move the DDL credential to OpenBao dynamic credentials, behind its own flag                          |
| #1622 | shape:dev-tooling | yes           | shape label and Files section added             | Domain registration expiry alert, with the RDAP read proven                                          |
| #1623 | shape:dev-tooling | yes           | shape label and Files section added             | Refine [Bring organization domains by delegation, with one platform default zone each](../domains/names-certificates/decisions/0042-organization-domains-by-delegation.md) and [The vps environment targets the persistent k3s node as a managed cluster](../domains/host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md) for the run-time domain, one zone and ACME                              |
| #1624 | shape:live-proof  | yes           | shape label and Files section added             | Prove acme-dns01 on vps: Let's Encrypt staging, then production, under one outcome                   |
| #1625 | shape:live-proof  | yes           | shape label and Files section added             | Prove external-dns on vps and flip nothing to sync                                                   |
| #1626 | shape:dev-tooling | yes           | shape label and Files section added             | Number and index the four drafted ingress decisions and point the older ADRs at them                 |
| #1628 | shape:impl        | yes           | shape label and Files section added             | Publish each Gateway from the vps host: a port table, a forward-path rule and the host addresses     |
| #1632 | shape:impl        | yes           | shape label and Files section added             | Refuse a vps overlay whose node ports or host addresses disagree with the port table                 |
| #1634 | shape:impl        | yes           | shape label and Files section added             | Create each suborg's internal wildcard ListenerSet and certificate from the Organization composition |
| #1636 | shape:impl        | yes           | shape label and Files section added             | Render each service's route, and the listener and certificate of its claimed external names, from it |
| #1640 | shape:impl        | yes           | shape label and Files section added             | Switch certificates to the production issuers behind acme-production                                 |
| #1642 | shape:impl        | yes           | shape label and Files section added             | Make the hostname constraint read claims from the Service and cover every hostname-carrying kind     |
| #1644 | shape:impl        | yes           | shape label and Files section added             | Back up every backed-up database daily: a read-only role and a job that reads the replica when there |
| #1645 | shape:impl        | yes           | shape label and Files section added             | Answer the internal zone from the platform DNS on the vps tailnet address                            |
| #1646 | shape:impl        | yes           | shape label and Files section added             | Show each hostname's chain in kore platform status and alert on certificate expiry                   |
| #1647 | shape:impl        | yes           | shape label and Files section added             | Record the freshness of each backup and show it in the backups row on vps                            |
| #1648 | shape:live-proof  | yes           | shape label and Files section added             | Write the live proof for the internal path on vps and record one outcome per flag                    |
| #1649 | shape:impl        | yes           | shape label and Files section added             | Take a backup on demand with kore data backup                                                        |
| #1650 | shape:impl        | yes           | shape label and Files section added             | Restore a database from the backup target on the controller                                          |
| #1651 | shape:live-proof  | yes           | shape label and Files section added             | Add the dispatched public-probe job and write the live proof for the external path                   |
| #1652 | shape:decision    | yes           | shape label and Files section added             | Decide when a backup is restorable and record the drill evidence                                     |
| #1653 | shape:impl        | yes           | shape label and Files section added             | Remove the per-service Gateway path, the foreign-host fallback and the old gateway field             |
| #1654 | shape:impl        | yes           | shape label and Files section added             | Refuse a destroy without a restorable backup and take a final backup before any data removal         |
| #1655 | shape:impl        | yes           | shape label and Files section added             | Refuse a platform rollout that changes databases or OpenBao unless they are restorable               |
| #1657 | shape:impl        | yes           | shape label and Files section added             | Clone a database from the live primary into a scratch database, never stored                         |
| #1658 | shape:impl        | yes           | shape label and Files section added             | Take a backup as the first PreSync hook of any release that carries a migration                      |
| #1659 | shape:impl        | yes           | shape label and Files section added             | Snapshot OpenBao daily, encrypted, to the backup target                                              |
| #1660 | shape:impl        | yes           | shape label and Files section added             | Restore an OpenBao snapshot from the controller into a fresh instance                                |
| #1661 | shape:impl        | yes           | shape label and Files section added             | Copy every image a record names into the vps registry from the controller                            |
| #1662 | shape:impl        | yes           | shape label and Files section added             | Hold every app unsynced after a rebuild until its databases are restored                             |
| #1663 | shape:impl        | yes           | shape label and Files section added             | Verify a restore every week without a person, with a canary database and a drill-only identity       |
| #1664 | shape:dev-tooling | yes           | shape label and Files section added             | Copy the stage ledger to the backup target daily, encrypted                                          |
| #1665 | shape:impl        | yes           | shape label and Files section added             | Tell the owner when a backup fails or goes missing, notify-only                                      |
| #1668 | shape:impl        | yes           | shape label and Files section added             | Run the interim backup target as SeaweedFS in its own Incus container                                |
| #1670 | shape:dev-tooling | yes           | shape label and Files section added             | Number and index the drafted backup decisions and record the drill-only identity exception           |
| #1671 | shape:live-proof  | yes           | shape label and Files section added             | Live drill: restore a real backup from the target into a scratch database                            |
| #1672 | shape:live-proof  | yes           | shape label and Files section added             | Live drill: rebuild the platform on a rehearsal k3s from a backup                                    |
| #1673 | shape:impl        | yes           | shape label and Files section added             | Let a suborg be a sandbox: claims confined to its own zone and an internal certificate from the in-c |
| #1675 | shape:impl        | yes           | shape label and Files section added             | Add a per-client rate key once a live proof shows the proxy sees the real client address             |
| #1678 | shape:impl        | yes           | shape label and Files section added             | Foreign-name certificates by HTTP-01, one per name, behind acme-dns01                                |
| #1701 | shape:impl        | yes           | shape label and Files section added             | Print the failing pod logs before a failed platform release rolls back                               |
| #1841 | shape:impl        | yes           | shape label and Files section added             | feat(templates): keep the golden-path BFF session in a shared store so the signed-in BFF scales      |
| #1923 | shape:decision    | yes           | shape label and Files section added             | Lane run: owner items                                                                                |
| #1953 | shape:impl        | yes           | shape label and Files section added             | fix(platform): refuse a helm rollback of an app release Argo CD owns                                 |
| #1978 | shape:dev-tooling | yes           | shape label and Files section added             | The PR secrets scan reads every branch on origin, so one stale branch fails every PR                 |
| #1998 | shape:impl        | yes           | shape label and Files section added             | secrets tokens rolls the external-dns consumer on token rotation                                     |
| #2004 | shape:impl        | yes           | shape label and Files section added             | Gatekeeper: the workload-defaults constraint audits the PodDisruptionBudget and the autoscaled repli |
| #2037 | shape:impl        | yes           | shape label and Files section added             | Backstage proxy still crash-loops on OIDC 503 after a Keycloak upgrade with both Keycloak waits on:  |
| #2049 | shape:dev-tooling | yes           | shape label and Files section added             | Judge precheck refuses feature-flagged for a change gated by an already-existing off flag            |
| #2050 | shape:dev-tooling | yes           | shape label and Files section added             | Judge merge does not require the PR to be up to date with main: two green PRs broke main             |
| #2051 | shape:dev-tooling | yes           | shape label and Files section added             | Read-only role panes cannot file a session report, so done judge/reviewer/advisor panes cannot be cl |
| #2052 | shape:impl        | yes           | shape label and Files section added             | kore local up leaves flag-off resources behind after a flag-on run, breaking the next run            |
| #2053 | shape:dev-tooling | yes           | shape label and Files section added             | Unit test-budget check fails CI on 14-100 ms overruns under load                                     |
| #2054 | shape:dev-tooling | yes           | shape label and Files section added             | `decision ask` refuses a plain ticket: it needs an idea record, so lanes cannot get a recorded decis |
| #2066 | shape:dev-tooling | yes           | shape label and Files section added             | ledger-watch exits when `hc events` prints a line that is not an event, though hc matches the pin    |
| #2067 | shape:impl        | yes           | shape label and Files section added             | Route the domain expiry alert through the contact point with an in-cluster RDAP exporter             |
| #2088 | shape:dev-tooling | yes           | shape label and Files section added             | review run: principles-review panes stop in 30s without a report                                     |
| #2100 | shape:dev-tooling | yes           | shape label and Files section added             | The role-read-only guard blocks git and sed commands that only read                                  |
| #2101 | shape:dev-tooling | yes           | shape label and Files section added             | The role-worktree guard blocks scratchpad writes and repo-relative paths                             |
| #2102 | shape:dev-tooling | yes           | shape label and Files section added             | retro-scan counts role launch prompts as user corrections                                            |
| #2103 | shape:dev-tooling | yes           | shape label and Files section added             | "Unknown skill: test-driven-development" in 78 sessions although the skill exists                    |
| #2104 | shape:dev-tooling | yes           | shape label and Files section added             | Writers post bare gh comments without the signed sender line                                         |
| #2105 | shape:dev-tooling | yes           | shape label and Files section added             | Promote the bare-agent-start-hc guardrail to enforce                                                 |
| #2106 | shape:dev-tooling | yes           | shape label and Files section added             | Archive or rewrite the unused agent definition judgment                                              |
| #2107 | shape:dev-tooling | yes           | shape label and Files section added             | retro-scan misses skills loaded by slash command and proposes removing retro                         |
| #2108 | shape:dev-tooling | yes           | shape label and Files section added             | retro-scan runs out of memory at the default Node heap                                               |
| #2115 | shape:decision    | yes           | Files section added                             | Owner purchases: the platform domain and the off-host backup bucket                                  |
| #2122 | shape:impl        | yes           | shape label and Files section added             | Refuse the Argo CD rollback only once kore-config-delivery is installed                              |
| #2132 | shape:dev-tooling | yes           | shape label and Files section added             | review run reposts a stale reviewer report from an earlier head                                      |
| #2145 | shape:impl        | yes           | shape label and Files section added             | Record agentgateway data-plane evidence from the pod scrape only, not the duplicate service scrape   |
| #2171 | shape:impl        | yes           | shape label added                               | flow constraint groups WIP by shape stage and product once those labels exist                        |
| #2187 | shape:impl        | yes           | shape label added                               | flow ladder reports the two-way-door share and its reverts by week of merge                          |
| #2189 | shape:impl        | yes           | shape label added                               | flow ladder reports the default share and reverted defaults by week of default                       |
| #2208 | shape:impl        | yes           | shape label added                               | AGENTS.md line and harness idea for judge-evidence                                                   |
| #2212 | shape:live-proof  | yes           | shape label added                               | Audit gate: 20 consecutive audited pull requests with every would-refuse confirmed real              |
| #2215 | shape:activation  | yes           | shape label added                               | File judge-evidence and the kore/evidence status guard as one guardrail request batch                |
| #2217 | shape:activation  | yes           | shape label added                               | Owner approves both evidence guardrails; AGENTS.md marker becomes Enforced                           |
| #2251 | shape:impl        | yes           | shape label added                               | decision post brief files a brief issue with its sender line and recorded model                      |
| #2252 | shape:impl        | yes           | shape label added                               | decision post verdict records a challenger's verdict and refuses the same model or the author's sess |
| #2254 | shape:impl        | yes           | shape label added                               | Record the check's route beside each verdict, behind the off flag decision-two-way-check             |
| #2256 | shape:impl        | yes           | shape label added                               | decision answer closes a decision on approve or option X, naming what it unblocks                    |
| #2257 | shape:impl        | yes           | shape label added                               | decision answer: reject closes a decision and sends its direct dependents to triage                  |
| #2258 | shape:impl        | yes           | shape label added                               | decision answer: hold makes a one-way wait and a question pauses the default                         |
| #2259 | shape:impl        | yes           | shape label added                               | decision answer: free text gets the researcher's read-back before it acts                            |
| #2260 | shape:impl        | yes           | shape label added                               | approve all on #1923 approves exactly the decisions in the inbox block when it was written           |
| #2261 | shape:impl        | yes           | shape label added                               | decision two-way-digest --since <date> [--json] lists defaults and unasked merges                    |
| #2262 | shape:impl        | yes           | shape label added                               | decision inbox renders the inbox and the two-way digest into #1923                                   |
| #2264 | shape:impl        | yes           | shape label added                               | decision default closes due two-way decisions, in audit behind decision-default-on-silence           |
| #2265 | shape:impl        | yes           | shape label added                               | Record decision.overturned when the owner reopens or edits a defaulted decision                      |
| #2266 | shape:impl        | yes           | shape label added                               | The kore-agents tick runs decision answer, decision inbox and decision default                       |
| #2268 | shape:decision    | yes           | shape label added                               | Seed brief 1 of 5: #2115, the owner purchases                                                        |
| #2269 | shape:decision    | yes           | shape label added                               | Seed brief 2 of 5: kore-vps access for kore-agents                                                   |
| #2270 | shape:decision    | yes           | shape label added                               | Seed brief 3 of 5: #1485, app delivery, judgment and activation                                      |
| #2271 | shape:decision    | yes           | shape label added                               | Seed brief 4 of 5: #1565, building, evaluating, signing and attesting an app's images                |
| #2272 | shape:decision    | yes           | shape label added                               | Seed brief 5 of 5: #1594, a new suborg's OpenBao access                                              |
| #2273 | shape:live-proof  | yes           | shape label added                               | Audit outcome for decision-two-way-check: the check's routes against the challengers' verdicts       |
| #2274 | shape:activation  | yes           | shape label added                               | Owner: activate decision-two-way-check in local                                                      |
| #2275 | shape:live-proof  | yes           | shape label added                               | Audit outcome for decision-default-on-silence: a window with real would-default events               |
| #2276 | shape:activation  | yes           | shape label added                               | Owner: activate decision-default-on-silence in local, confirming the default period                  |
| #2282 | shape:dev-tooling | yes           | shape label added                               | kb-check: CAPABILITIES.md must match what the status command writes                                  |
| #2286 | shape:dev-tooling | yes           | shape label added                               | Audit pull requests that touch paths outside their product                                           |
| #2287 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Images: supply and trust                                         |
| #2290 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Golden-path app kit                                              |
| #2292 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Suborg tenancy                                                   |
| #2293 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Secrets                                                          |
| #2294 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Host and node                                                    |
| #2295 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Platform releases                                                |
| #2296 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Evidence and activation                                          |
| #2297 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Data protection and recovery                                     |
| #2298 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Name serving                                                     |
| #2299 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Names and certificates                                           |
| #2300 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Signals and alerts                                               |
| #2301 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Factory delivery loop                                            |
| #2302 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Mesh and network security                                        |
| #2303 | shape:dev-tooling | yes           | shape label added                               | Split cross-domain tickets (host maintenance and names): #1539, #1540, #1632, #1636, #1640, #1646, # |
| #2304 | shape:dev-tooling | yes           | shape label added                               | Split cross-domain tickets (data protection and recovery): #1644, #1655, #1658, #1664                |
| #2305 | shape:dev-tooling | yes           | shape label added                               | Split cross-domain tickets (evidence, activation and mesh): #1530, #1562, #1605, #2118               |
| #2306 | shape:decision    | yes           | shape label added                               | Batched owner brief: charter refusals that drop a filed item or argue for a permanent never          |
| #2310 | shape:dev-tooling | yes           | shape label added                               | Convert every code header that links an ADR to `// ADR: NNNN`                                        |
| #2311 | shape:dev-tooling | yes           | shape label added                               | Harness callers find ADRs by number: flag verdict code, adr new and supersede, and index generation  |
| #2312 | shape:dev-tooling | yes           | shape label added                               | Agent definitions, the PR template and skills refer to ADRs by number                                |
| #2313 | shape:dev-tooling | yes           | shape label added                               | adr new and write-adr take a domain and write into its folder once its charter has merged            |
| #2315 | shape:dev-tooling | yes           | shape label added                               | Move script: move one domain's ADRs, rewrite every link, regenerate the index and moved.md           |
| #2316 | shape:dev-tooling | yes           | shape label added                               | Contract: rewrite links on main, check open pull requests, remove the lookup fallback                |
| #2317 | shape:dev-tooling | yes           | shape label added                               | Root ADRs carry scope: platform, and kb-check refuses one without it                                 |
| #2318 | shape:dev-tooling | yes           | shape label added                               | domain.md describes the multi-context layout, and the root glossary becomes the term index           |
| #2332 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Telemetry (dormant)                                              |
| #2333 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Identity and access (dormant)                                    |
| #2334 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Admission policy (dormant)                                       |
| #2335 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Operator portal and GitOps (dormant)                             |
| #2336 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Data services (dormant)                                          |
| #2337 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Local environment (dormant)                                      |
| #2338 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Kore CLI (dormant)                                               |
| #2339 | shape:dev-tooling | yes           | shape label added                               | Charter, capabilities and glossary: Catalog engine (dormant)                                         |
| #2351 | shape:impl        | yes           | shape label added                               | The owner's two-way digest embeds the capability ladder's falls                                      |
| #2354 | shape:impl        | yes           | shape label added                               | Measure the hooks' CPU cost on kore-agents, then serve hooks from one resident process if it is wort |
| #2370 | shape:dev-tooling | yes           | shape label added                               | kb-check: surface malformed charter and capability front matter as findings                          |
| #2406 | shape:impl        | yes           | shape label added                               | judge-evidence's false-refusal and would-pass-missing metrics in the flow report and outcome summary |
| #2408 | shape:impl        | yes           | shape label added                               | One scheduled GitHub poll on kore-agents instead of one per session start, behind poll-schedule      |
| #2413 | shape:impl        | yes           | shape label added                               | Ledger records issue reopens and flags turned off, so the capability ladder can count those falls    |
| #2414 | shape:impl        | yes           | shape label added                               | A capability can name the accepted ADR that decides it, so the ladder reads the ADR path to decided  |
| #2421 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: App flags (app-flags) (the tracer)                                                        |
| #2422 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: App release pipeline (app-release)                                                        |
| #2423 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Database change safety (database-change)                                                  |
| #2424 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Mesh and network security (mesh-security)                                                 |
| #2426 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Kore CLI (cli)                                                                            |
| #2427 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Platform releases (platform-releases)                                                     |
| #2428 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Signals and alerts (signals-alerts)                                                       |
| #2429 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Name serving (name-serving)                                                               |
| #2430 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Evidence and activation (evidence-activation)                                             |
| #2431 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Data protection and recovery (data-protection)                                            |
| #2432 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Secrets (secrets)                                                                         |
| #2433 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Host and node (host-node)                                                                 |
| #2434 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Suborg tenancy (suborgs)                                                                  |
| #2435 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Golden-path app kit (golden-path)                                                         |
| #2436 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Operator portal and GitOps (portal)                                                       |
| #2437 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Local environment (local-environment)                                                     |
| #2438 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Admission policy (policy)                                                                 |
| #2439 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Data services (data-services)                                                             |
| #2440 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Identity and access (identity)                                                            |
| #2441 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Telemetry (telemetry)                                                                     |
| #2442 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Catalog engine (catalog-engine)                                                           |
| #2443 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Names and certificates (names-certificates)                                               |
| #2444 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Images: supply and trust (images)                                                         |
| #2445 | shape:impl        | yes           | already compliant at the snapshot               | Move ADRs: Factory delivery loop (factory) (last in the chain)                                       |
| #2450 | shape:decision    | yes           | Files section added                             | decision: class .codex/skills/ as developer tooling in the judge                                     |
| #2458 | shape:impl        | yes           | shape label added                               | ledger poll-github pages each workflow's run listing instead of refusing past 200 runs               |
| #2471 | shape:dev-tooling | yes           | shape label and Files section added             | decide: a decision that fails the two-way-door test goes back to the researcher first                |
| #2472 | shape:dev-tooling | yes           | shape label and Files section added             | decide: a brief reaching the owner carries the strongest counter-argument and passed an outside-prod |
| #2473 | shape:impl        | yes           | shape label added                               | The two-way digest links each merged change's evidence                                               |
| #2481 | shape:impl        | yes           | shape label added                               | ledger poll-github catches up a stale window: commits and comments page with since, a capped events  |
| #2484 | shape:dev-tooling | yes           | shape label and Files section added             | judge precheck and pr check cannot read a diff of more than 300 files (GitHub 406)                   |
| #2493 | shape:decision    | yes           | Files section added                             | decision: accept [An app declares its flags and the platform holds their state](../domains/app-flags/decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) and say where an app's flag state lives                                    |
| #2494 | shape:impl        | yes           | Files section added                             | Capability request: the golden-path workload mounts its service's app flag state at /etc/kore/flags  |
| #2495 | shape:impl        | yes           | Files section added                             | Capability request: the delivery ApplicationSet passes each service's app flag state to its workload |
| #2498 | shape:decision    | yes           | Files section added                             | decision: accept [The platform bumps the app record and the judge merges it dark](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md) so the app release capabilities are decided                                |
| #2499 | shape:impl        | yes           | Files section added                             | Capability request: the delivery ApplicationSet drops the release-lock digest fallback after app-del |
| #2502 | shape:impl        | yes           | Files section added                             | Capability request: copy a candidate digest with its signatures into the vps registry and verify it  |
| #2505 | shape:decision    | yes           | Files section added                             | decision: accept [App migrations run before the rollout, expand first and contract after the soak](../domains/database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md) and say where the shadow migration's copy of the data comes from           |
| #2506 | shape:impl        | yes           | Files section added                             | Capability request: the golden-path workload runs a shadow migration hook before the migration hook  |
| #2509 | shape:decision    | yes           | Files section added (opened after the snapshot) | decision: record the agentgateway data-plane scrape bypass and its trade-off                         |
| #2512 | shape:impl        | yes           | shape label added (opened after the snapshot)   | Ledger records issue reopens and flow ladder counts them as falls                                    |
| #2514 | shape:decision    | yes           | Files section added (opened after the snapshot) | decision: flag-off facts for the capability ladder (#2413), default C on silence                     |
| #2517 | shape:impl        | yes           | shape label added (opened after the snapshot)   | ledger poll-github keeps a request budget and a rate reserve, and catches up in steps                |
| #2518 | shape:impl        | yes           | shape label added (opened after the snapshot)   | ledger poll-github pages the owner-action pull request and review listing past 200                   |

## Skipped

- **#2154 sub-issues** (23, out of scope): #2182, #2204, #2213, #2218, #2219, #2220, #2221, #2224, #2225, #2226, #2229, #2230, #2231, #2232, #2233, #2235, #2238, #2352, #2353, #2449, #2455, #2483, #2486.
- **Spec parents** (37, `spec` label): #615, #806, #818, #998, #1105, #1128, #1129, #1130, #1131, #1149, #1150, #1151, #1172, #1173, #1174, #1175, #1176, #1194, #1195, #1230, #1231, #1232, #1233, #1234, #1356, #1489, #1510, #1511, #1527, #1561, #1610, #1611, #1612, #2154, #2156, #2157, #2222.
- **Idea mirrors** (8): #804, #1988, #1989, #2019, #2020, #2021, #2022, #2023.
