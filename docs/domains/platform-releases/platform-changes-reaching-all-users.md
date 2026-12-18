---
status: draft
summary: A draft list of the platform changes that reach all users at once. It gives nine gap rows, each with the reason it has no staged path yet and the product that owns it. Owner-main accepted the draft; it files no capability request and no ticket.
last-verified: 2026-12-18
---

# Platform changes that reach all users at once (draft)

This draft answers the first two bullets of the decide ticket below.

[List the platform changes that reach all users at the same time, and give each a staged path or a decision record](https://github.com/corekraft/kore/issues/5724)

The draft comes from the decision
[Decision: Part 1: Should the owner approve the list of platform changes that reach all users at once? Part 2: Should the owner file gap requests, and in which backlog?](https://github.com/corekraft/kore/issues/6633).
Owner-main accepted this draft on 2026-12-17, under the owner's delegation.

This page is a draft list, and it decides nothing. Each row that later picks between designs becomes its own decision record when the owner makes that choice.

The principle behind the list is
[A change activates in stages, each on proof](../../principles/platform/change-activates-in-stages.md).
A change that reaches all users at once has no stage that holds back a few users. Each gap row says why its change has no staged path yet.

This page names Secrets, OpenBao and the root key by name only. It holds no value, no token and no key material.

## How to read the gap rows

- Each row gives the change, then one reason line, then the owning product.
- The [context map](../context-map.md) names an upgrade capability only for Host and node. Every other owner row says that the map names none.
- A dormant owner has no lane. A request to it has no one to act on it. The row says so.
- Where the owner is unclear, the row says so. No row fixes an owner. Owner-main decides each request row by row.

## Gaps

| Platform change | Reason | Owning product |
| --- | --- | --- |
| Gatekeeper admission webhook upgrade | no staged path, because the outage record [Application admission fails closed during a Gatekeeper outage](../policy/decisions/0300-application-admission-fails-closed-during-a-gatekeeper-outage.md) covers outages, not upgrades, and no upgrade path is recorded. | Admission policy (dormant, no lane). The context map names no upgrade capability for it. |
| Argo CD upgrade, and the core releases on nonprod and prod | no staged path, because the release source runs nonprod first ([The delivery source of each release](decisions/0296-the-delivery-source-of-each-release.md)), but no accepted record gives an upgrade path for Argo CD itself, and the ownership record [Argo CD owns each release on kore-nonprod and kore-prod, and the image policy moves into Argo CD](../portal/decisions/0293-argo-cd-owns-each-release-on-kore-nonprod-and-kore-prod-and-the-image-policy-moves-into-argo-cd.md) is still proposed. | Operator portal and GitOps (dormant, no lane). The source sits in Platform releases. The context map names no upgrade capability for it. |
| Shared gateway listener or gateway class change | no staged path, because the platform owns the gateway and its listeners ([The platform owns the Gateway, its listeners and its certificate; charts own routes only](../name-serving/decisions/0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md)), so a listener change reaches every host at once. | Name serving. The context map names no upgrade capability for it. |
| agentgateway upgrade | no staged path, because the gateway belongs to Name serving and the enrollment belongs to Mesh and network security, and no record names an upgrade path for agentgateway. | Unclear. Name serving owns the gateway, and [Mesh and network security](../mesh-security/CAPABILITIES.md) owns enrollment. The context map names no upgrade capability for either. |
| Platform database change | no staged path, because the restore gate [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) is a gate, not a staged path, and the migration record [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md) covers apps only. | Unclear. Database change safety and Data protection and recovery each hold part of it. The context map names no owner for the platform database. |
| OpenBao upgrade, seal change or root key change | no staged path, because the current exception is [The OpenBao static seal key is a recorded exception to no plaintext on disk](../secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md), and the proposed record [The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception](../secrets/decisions/0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md) would replace it. No upgrade path is recorded. | Secrets. The context map names no upgrade capability for it. |
| cert-manager upgrade | no staged path, because the certificate record [One ACME certificate for each environment, with the solver chosen for each name](../name-serving/decisions/0301-one-acme-certificate-for-each-environment-with-the-solver-chosen-for-each-name.md) covers issuing certificates, not an upgrade, and no upgrade path is recorded. | Names and certificates. The context map names no upgrade capability for it. |
| Sealed Secrets upgrade | no staged path, because the [Secrets](../secrets/CHARTER.md) charter and its [capabilities](../secrets/CAPABILITIES.md) name no staged path for it. | Secrets. The context map names no upgrade capability for it. |
| Ambient Istio mesh upgrade (istiod, CNI, ztunnel) | no staged path, because the ambient mesh capability has no flag, since it predates flags, and no recorded decision names a staged upgrade path for it. | Mesh and network security. The context map names no upgrade capability for it. |

## Not gaps

These changes also reach all users at once. They are not gaps, so they get no ticket and are not counted above.

- **k3s pin upgrade.** Owner: Host and node. The context map names an upgrade capability for it, windowed k3s upgrades. The vps overlay has its flag off. Its live proof has not run yet, and its rehearsal stage is not decided. It waits for two proposed records:
  - [vps v1 is every applicable flag proven live, one per run, from release locks](../../decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md)
  - [The box is rebuilt from git, GHCR and backups under a recovery hold](../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md)
- **Node kernel reboot.** Owner: Host and node. The node is one node, so no staged path reaches a subset of users. The window record sets when it runs. No record yet states that reason, so this change needs a decision record before it has a reason on file.
- **Platform rollout to vps with a CRD-changing upgrade.** Owner: Platform releases. After rollout, the change moves forward only. The record [Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md) sets this.

## What this draft does not do

This draft files no capability request and no ticket. Each request that owner-main approves goes out one row at a time, to the owning product named in its row.
