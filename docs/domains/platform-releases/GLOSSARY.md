---
status: active
summary: The terms Platform releases uses in its own sense, from the platform release and its chart locks to lock drift, the rollout run and record, the rollback owner, the soak and platform pod sizing; shared terms link to the context map.
last-verified: 2026-11-29
---

# Platform releases glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the flag terms (feature flag, flag manifest, proof run), the
delivery loop's safety pattern and the work graph's shape. A word with another
meaning elsewhere is listed as a pair under
[Terms with two meanings](../terms-with-two-meanings.md): this
domain reads _soak_ and _rollout run_ in its own sense, defined below, not as
Evidence and activation's flag soak or App flags' rollout.

**Platform release**:
A version tag of this repository, `v<major>.<minor>.<patch>`. Its release
workflow publishes the platform's charts and images, signed as release
automation at that tag, and attaches the **Release chart lock** and the release
image lock.
_Avoid_: App release, deploy, build

**Chart lock**:
The file `platform-charts.lock.json`: one entry per platform chart, with its
version, its OCI path and the digest that was pushed and signed. Argo CD renders
each delivered chart by that digest.
_Avoid_: Chart list, Helm lock

**Release chart lock**:
The **Chart lock** attached to a **Platform release**, every entry signed as
`release.yaml@refs/tags/<tag>`. It is the only chart lock that counts for flag
activation ([Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)).
_Avoid_: Tag lock, final lock

**Main chart lock**:
The **Chart lock** the `charts-main` job writes on a push to `main`, signed as
`release.yaml@refs/heads/main` and kept 30 days as a workflow artifact named by
commit. It may feed a local proof, and never counts for activation unless its
digests equal the release lock's ([Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)).
_Avoid_: Dev lock, snapshot lock

**Content-addressed chart version**:
A chart's version `0.0.0-<12 hex of the sha256 of the staged chart tree>`. Equal
content gives the same version and a content change gives a new one, so a
version is never republished with different bytes.
_Avoid_: Chart tag, build number

**Lock drift**:
A handed-over release whose version in a **Chart lock** differs from the version
the checkout packages to. A run on that lock would test the published chart,
not the repository's.
_Avoid_: Stale chart, version skew

**Rollout run**:
A run that brings an environment to a **Platform release**, from its tag and
its locks: on vps, `kore platform up --environment vps` from kore-agents, never
scheduled in v1 ([Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md), `proposed`). Not an app flag's rollout.
_Avoid_: Deploy, sync

**Rollout record**:
The `platform.rolled-out` ledger event a **Rollout run** ends with. It names the
tag, each lock file's sha256 and each chart's name, version and digest. Only
`harness platform rollout-record` writes it, and only when every authorized
signer of both locks is release automation at that tag.
_Avoid_: Deploy log, release note

**Rollout drift**:
A difference between the last **Rollout record** and what
`kore platform status` reports: chart name and version only. Images are not
compared in v1.
_Avoid_: Config drift, out of sync

**Rollback owner**:
The one tool a release rolls back through, which is its desired-state owner. A
release Argo CD owns rolls back by a git revert of its record; a kore-owned Helm
release by a reverted lock and a `kore platform up`, with Helm's own
`--rollback-on-failure` kept for a failed upgrade. Never `helm rollback` under
Argo CD once `release-recovery-argocd-refusal` is on ([Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md), `proposed`);
while it is off, kore's recovery still rolls a canceled upgrade back with Helm.
_Avoid_: Helm rollback, undo

**Pre-delivery window**:
The time, with `platform-argocd-delivery` on, before `kore-config-delivery` is
installed. In it Helm still installs the releases the catalog marks
`owner: argocd`, so Helm is their only owner and may still roll them back
([Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md); #2122).
_Avoid_: Handover gap

**Soak**:
The time a release stays rolled out under watch, with no revert and no failed
health, before a contract step that depends on it may follow. Each rollout sets
its own ([Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md), `proposed`). For an app's contract release, Database change
safety's soak window is that clock. Not a flag soak.
_Avoid_: Bake time, burn-in

**Platform pod sizing**:
Every container of a platform release declares a CPU request and a memory
request equal to its memory limit, taken from the vps measurement and never
guessed ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md), `proposed`). It does not make a pod Guaranteed: only the four
data-path components also set CPU limits equal to their requests.
_Avoid_: Guaranteed QoS, resource limits
