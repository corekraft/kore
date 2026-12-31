# Support Windows and Upgrade Order

What Kore supports, in which order to upgrade it, and how each step is checked.
Versions live only in [`infra/catalog/versions.yaml`](../../infra/catalog/versions.yaml);
this page never copies them. Evidence per pin is in
[`infra/catalog/compatibility.md`](../../infra/catalog/compatibility.md).

Commands below are written as `kore ...`; run them as
`mise exec -- npm --prefix tools/kore run kore -- ...` (see the
[operator guide](../guides/operator.md)).

## Support window

Kore is pre-1.0 and ships a local platform only. The window is deliberately
narrow:

- **One supported generation: the one in the repository at the tag you run.**
  Kubernetes, controllers, charts, images, and policy bundles are pinned
  together, and `compatibility.md` records the combination that was validated.
  A mix of pins from two tags is unsupported.
- **Upgrade from the previous tag only.** An upgrade from older than the
  previous release tag is unsupported; recreate the profile instead (export
  data first, see [registry and data recovery](registry.md#data-export-and-restore)).
- **Kubernetes** follows the k3s image pinned in
  `infra/catalog/versions.yaml` (`images.k3s`). No older minor is
  supported.
- **Tag cadence.** Tags come from release-please
  ([README](../../README.md#releases)); each tag's `CHANGELOG.md` entry is the
  release note.

**Gap:** no automated upgrade test from the previous version catalog exists
(plan Step 15, "Add upgrade tests"), and no release has been tagged after a
fresh-install and upgrade pass. Until one does, treat the order below as the
procedure and the live bootstrap as the proof.

## Upgrade order

Upgrade one layer at a time and stop at the first failure. Every mutation names
its environment and the configured kube context.

1. **Read the change.** `CHANGELOG.md`, `infra/catalog/compatibility.md`, and
   the diff of `infra/catalog/versions.yaml` and `components.yaml`.
2. **Validate offline.** `kore validate --environment local` checks catalogs,
   release ordering, seeds, and image pins; `kore doctor --environment local`
   checks the pinned host tools. Both are read-only.
3. **Export retained data.** `kore data export --environment local` (needs a
   real age recipient in `.sops.yaml`). Skip only when nothing is retained.
4. **Tooling.** Update the host tools with `mise install`; the `kore` command
   itself is the checked-out `tools/kore`, rebuilt by each `npm run kore`.
5. **Kubernetes.** A new `images.k3s` pin does not change a running k3d
   cluster. **Gap:** no test proves that `kore cluster up` upgrades an existing
   k3d cluster's Kubernetes version; the supported path is `kore local down
--prune` (with `--purge-data` only after a verified export) and a fresh
   `kore local up`.
6. **CRDs and controllers, then charts.** `kore platform up --environment
local` reconciles in catalog order: CRD-owning controllers first
   (Gateway API, cert-manager, Gatekeeper, Policy Controller, Istio,
   Crossplane, External Secrets, CloudNativePG, OpenTelemetry), then the
   configuration phase. A release whose chart or values hash is unchanged is
   skipped; a changed one is upgraded with `helm upgrade --install`. For a release that Argo CD owns, Argo CD applies the change from the chart lock, not Helm. Helm does
   not upgrade CRDs shipped in a chart's `crds/` directory; the catalog's
   `ownsCRDs` and `ownsCRDGroups` name who owns each, and `kore platform
status` reports CRDs with no owner or several ([Own runtime-installed CRDs by API group, and audit them in status](../domains/catalog-engine/decisions/0057-runtime-crd-ownership.md)); CRDs in an
   environment's `providerOwnedCRDGroups` count as the provider's ([Environments declare the CRD groups their provider owns](../domains/catalog-engine/decisions/0088-provider-owned-crd-groups.md)).
   **Gap:** CRD conversion and rollback before a controller upgrade is not
   validated (plan Step 15); read the controller's own upgrade notes first.
7. **Policy bundles.** Gatekeeper templates and constraints and the OPA bundle
   are catalog components. Step 6 applies them where kore owns them, and Argo CD applies them where Argo CD owns them. See
   [policy changes](policy-changes.md).
8. **Applications.** `kore app up <name> --environment local` again; the
   application contract (resources and workload charts, signed digest) does
   not change across a supported upgrade.
9. **Verify.** `kore platform status --environment local` must show every row
   ready, including `registry-trust`, `image-inventory`, `crd-ownership`,
   `capacity`, and the admission gate.

`kore local up` runs steps 6 and 8 together and is idempotent; a second run
upgrades nothing.

The version fence of `kore platform up` (flag `platform-up-version-fence`, off in
every environment) does not stop a run that read the record, paused, and then
changes the cluster, so the lease file for live runs on kore-nonprod is still
necessary
([the version fence and the lease file](../domains/platform-releases/decisions/0442-platform-up-refuses-an-older-commit-by-a-version-fence-and-the-lease-file-stays.md)).

## Rollback

- **A failed release:** rerun `kore platform up`. Reconcile uninstalls a release
  that never reached `deployed` and retries once. A canceled upgrade is rolled
  back by Kore to its last deployed revision. With `release-recovery-argocd-refusal`
  on and `kore-config-delivery` installed, a release Argo CD owns is refused
  with its git revert named. Before that delivery is installed, or with the
  flag off, it rolls back as before. Helm's own
  `--rollback-on-failure` still rolls back a failed upgrade of a Kore-owned
  release. A kill during a mutation leaves a lock that the next run recovers
  when its owner is gone; read `kore journal --environment local` for what was
  interrupted.
- **A release Argo CD owns:** with `release-recovery-argocd-refusal` on and
  `kore-config-delivery` installed, Kore never rolls it back through Helm
  ([Rollback goes through the release owner and host maintenance never drains](../domains/platform-releases/decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md)). Roll it back with a `git revert` of its record in
  `infra/catalog/components.yaml`, or turn `platform-argocd-delivery` off to hand
  it back to Helm. Until `kore-config-delivery` is installed, Helm still owns
  these releases and rolls them back. The flag stays off in every overlay until
  a recorded live outcome turns it on (issue 1541).
- **A Kore-owned Helm release:** roll it back by reverting its lock and running
  `kore platform up`.
- **A bad version bump:** revert the commit that changed the pin and rerun
  `kore platform up`. **Gap:** (plan Step 15, "Add upgrade tests from the
  previously supported version catalog") there is no `kore` command that rolls a single
  release back; Helm's own `helm rollback` is outside Kore's tested paths, and a
  CRD-bearing controller may not be rolled back safely.
- **Data:** restore the export with `kore data restore` into a fresh profile.
