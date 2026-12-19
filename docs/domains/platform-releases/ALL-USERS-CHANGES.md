# Platform changes that reach all users at once

This file lists each kind of platform change that can reach all users at once. It names the domain that owns each change. The owner chose this file for the list. The decision issue is [Decision: Should the owner accept the corrected list of platform changes that reach all users at once?](https://github.com/corekraft/kore/issues/6349). This file changes no flag, no owner and no ticket.

## Check status

The rework pass checked these rows against their records:

- Mesh node agents.
- Platform DNS.
- cert-manager.
- External Secrets Operator.
- OpenBao.
- Crossplane controller.
- Keycloak.
- Telemetry collector.
- External DNS.

Nobody re-checked these rows:

- Node kernel reboot and k3s upgrade.
- Shared gateway proxy.
- Admission controllers.
- Platform database upgrade.
- Platform charts and config.
- A platform flag turned on in an environment.
- Platform pod sizing flags.
- Argo CD and the delivery controllers.

Both outside challenges warned about these rows. Each row is a first-brief claim. Its owning domain must confirm it.

"Owner open" means the owner has not decided the owner of record. The domain that the brief named stays in the notes of that row.

## The list

| Change | Owner | Staged path | Record | Gap |
|---|---|---|---|---|
| Node kernel reboot and k3s upgrade | Host and node | None. One node serves every user. | [Host and k3s changes follow the same safety patterns and run in a maintenance window](../host-node/decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md) | No decision orders non-prod before prod. Not re-checked. |
| Shared gateway proxy and Gateway API pins | Name serving | New listeners sit behind flags. The database-routes flag is off in every overlay. | [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md) | Not re-checked. |
| Admission controllers: Gatekeeper and the policy controller | owner open | Each constraint runs in dryrun first. | [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md) | The brief named Policy, a dormant domain, for Gatekeeper. Images for the policy controller. Not re-checked. |
| Platform database upgrade: CloudNativePG, the PostgreSQL composition and Keycloak's database | Database change safety | None for the upgrade itself. Platform releases runs it. Data protection takes the backup. | None cited. | A ticket is to be filed. No one has filed it. The outside challenge found no record that gives this domain the upgrade. Not re-checked. |
| Platform charts and config at each rollout run | Platform releases | A behaviour change sits behind a flag that is off in every overlay. | [Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md) and [A timer on kore-vps rolls out the platform from main](decisions/0247-a-timer-on-kore-vps-rolls-out-the-platform-from-main.md) | A change to a CRD is forward-only. No gap is stated. Not re-checked. |
| A platform flag turned on in an environment | Evidence and activation | Per environment, each with its own proof. No per-user stage. | None found. | The platform-flag rule is a separate brief. Not re-checked. |
| Platform pod sizing flags | Platform releases, with Host and node for the budget | The flags are off in every overlay. Turning one on reaches all platform pods in that environment at once. | None found. | [Capability request: prove and activate the platform sizing flags on vps](https://github.com/corekraft/kore/issues/2527). Not re-checked. |
| Mesh node agents: istiod, istio-cni and ztunnel | Mesh and network security | None. The three charts have no flag, because the mesh is older than flags. | [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md) and [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md) | No staged path. ztunnel carries the traffic of every enrolled pod on its node. |
| Argo CD and the delivery controllers | owner open | None found. | None found. | The brief named Operator portal and GitOps, a dormant domain. Not re-checked. |
| Platform DNS, the chart that renders kore-platform-dns | Names and certificates | The catalog entry has no feature flag. Two environment flags govern parts of it: platform-dns-host-address, off in local and vps, and platform-dns-fixed-service, on in nonprod and prod. | [Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md) and [Internal names resolve through the platform DNS on the tailnet by split DNS](../names-certificates/decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md) | The Names and certificates capabilities cite a flag named platform-dns. The flags file does not declare it. The owner must reconcile the name. |
| cert-manager | Names and certificates | None. The catalog entry has no flag. The chart installs in the bootstrap phase. An upgrade reaches every certificate that cert-manager issues in an environment at once. | [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](../names-certificates/decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md) | No staged path. |
| External Secrets Operator | Secrets | None. The catalog entry has no flag. The Secrets capability for delivery through External Secrets has no flag either. | [Deliver secrets through External Secrets from encrypted sources](../secrets/decisions/0009-encrypted-secrets-through-external-secrets.md) | No staged path for an operator upgrade. |
| OpenBao | Secrets | The openbao flag, per environment. It is off in vps, nonprod and prod. Turning it on reaches every user in that environment at once. | [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](../secrets/decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) and [The OpenBao static seal key is a recorded exception to no plaintext on disk](../secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) | The platform-flag rule. Not checked: whether the chart renders the same with the flag off. |
| Crossplane controller, pinned in the versions file | owner open | None. | [Expose PostgreSQL as a namespaced Crossplane platform API](../data-services/decisions/0008-crossplane-postgresql-platform-api.md), for the database composition only. | The catalog engine installs the controller, and the catalog engine is dormant. No charter names an owner for the controller or its values file. Naming an owner is an architecture decision. |
| Keycloak: the operator, the provider and the platform realm | owner open | The platform-portal flag, on in local, vps, nonprod and prod. The keycloak-public-route flag is on in nonprod and prod. Each change reaches every operator in an environment at once. | [Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md) | The brief named Identity and access, a dormant domain. |
| Telemetry collector: the OpenTelemetry collector and its node agent | owner open | None. The catalog entry has no flag. The collector-health-alerts flag covers only Prometheus rules. The collector is the only telemetry ingress, so a fault reaches every signal. | [Make the OpenTelemetry Collector the only telemetry ingress](../telemetry/decisions/0010-opentelemetry-collector-ingestion.md) | The brief named Telemetry, a dormant domain. A staged path is missing. |
| External DNS | Names and certificates | The external-dns flag, per environment. It is off in vps, nonprod and prod. It requires external-gateway. | [external-dns publishes route records for the external Gateway behind external-dns](../names-certificates/decisions/0162-external-dns-publishes-route-records-for-the-external-gateway-behind-external-dns.md) | None found in the rework pass. |

"Staged path" means a flag or another stage that reaches users in steps. "Per environment" means one environment at a time, not one user at a time.

## Version pins

The pin hold in [A timer on kore-vps rolls out the platform from main](decisions/0247-a-timer-on-kore-vps-rolls-out-the-platform-from-main.md) holds each commit that changes a version pin. A session then does a hand rollout. The versions file pins the components of the rows above, from the shared gateway proxy to the Crossplane controller and from cert-manager to External DNS. The rework pass did not check whether the catalog uses the Keycloak pin keys.

A rollout to vps reaches every vps user at once. While the apply flag is off on vps, the timer applies nothing. The apply flag is off on vps today.

The platform releases charter says that a rollout to vps that runs by itself is not offered. That line predates the timer decision. The owner should align the charter.

## Stays open

This file records the list. It does not decide the following, and each stays with the owner:

- The owner of record for each row marked owner open.
- The gap tickets. Nobody files them in this change.
- The platform-flag rule. It needs its own brief, because it would replace the per-user stages of [A change activates in stages, each on proof](../../principles/platform/change-activates-in-stages.md).
- Turning on any flag. A flag turns on only through its proof.
- Any change to a version pin.
