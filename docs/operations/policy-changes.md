# Policy Change Review, Promotion, Rollback, and Exemptions

Two policy systems act on a cluster: Gatekeeper constraints
([Gatekeeper policy families ship in audit mode, tested with gator](../domains/policy/decisions/0017-gatekeeper-policy-families-audit-first.md)) and the
OPA authorizer bundle behind Istio
([Enforce workload identity natively before OPA](../domains/identity/decisions/0014-native-identity-before-opa.md),
[Deploy the tested OPA bundle from the chart](../domains/identity/decisions/0018-opa-bundle-chart-single-source.md)); image
admission is a third, owned by Sigstore Policy Controller
([Application namespace image admission](../domains/images/decisions/0032-application-namespace-image-admission.md)).
Commands are written as `kore ...` (see the [operator guide](../guides/operator.md)).

## Review

A policy change is a pull request that changes one of:

- `infra/policies/gatekeeper/templates` and `constraints` with its suite in
  `infra/policies/gatekeeper/tests`;
- `infra/policies/opa/bundles/v1` (`policy.rego` with `policy.spec.rego`);
- the `trust` block of an environment's `image-policy` values.

The reviewer checks that a test fails without the change, that a deny case
exists for what is being restricted, and that the exemption list is not widened
without a reason in the pull request. Run, before commit:

```sh
mise run test-gatekeeper
mise run test-opa
mise run validate
```

`kore validate --environment <name>` checks the overlay's `trust` block (exact
identities only). The `add-policy` skill in `skills/add-policy/SKILL.md`
describes the workflow.

## Observe, then enforce

Every Gatekeeper constraint ships with `enforcementAction: dryrun`. Promote one
constraint at a time (a pull request per constraint). The commands edit the
repository only; they never touch a cluster
([A repeatable constraint promotion and rollback procedure](../domains/policy/decisions/0072-constraint-promotion-procedure.md)).

1. **Audit.** Read the constraint's audit on the live cluster and record it:

   ```sh
   kubectl --context kore-local get koreworkloadidentity.constraints.gatekeeper.sh kore-workload-identity --output json \
     | kore policy record kore-workload-identity --environment local --audit -
   ```

   Only the audit time and violation count are kept in
   `infra/policies/gatekeeper/promotions/<constraint>.json`.

2. **Promote.** `kore policy promote kore-workload-identity --environment local`
   changes that one constraint from `dryrun` to `deny`. It refuses, changing
   nothing, when the record is missing, shows any violation, has no evidence for
   the environment, or is older than 14 days (audit again). Fix the platform
   rather than record a reviewed exception; the platform and its controllers
   must comply.
3. **Review and apply.** Commit the two changed files in a pull request;
   `kore validate --environment local` applies the same evidence checks. Then
   merge it and apply it as in [Where Argo CD owns the constraint](#where-argo-cd-owns-the-constraint).
4. **Verify.** `kore platform status --environment local` must stay ready;
   then `kore app up <name> --environment local` for each application.

Image admission follows the same order with a different lever: `trust.mode:
warn` admits with a warning, `enforce` denies
([Application namespace image admission](../domains/images/decisions/0032-application-namespace-image-admission.md)).
Local is on `enforce`; a new policy starts on `warn`.

The offline tests prove refusal with violations, with stale or missing
evidence, and the rollback. The live round trip (`test:live:policy`) is opt-in.
It needs a running kore-local cluster, a `reference` Deployment, a fresh
zero-violation audit of `kore-workload-identity`, and the
`kore-workload-identity` constraint at `dryrun`. Run it as
`npm --prefix tools/kore run test:live:policy`. It promotes
`kore-workload-identity`, proves a default-ServiceAccount workload is rejected,
rolls back, and proves it is admitted again. It has not run live yet, and no
committed constraint is promoted.

The preload `tools/kore/src/runtime/live-lock-setup.ts` of the live suites only
calls `holdLiveLock` and reads no lock variable. `liveDeliveryLocks` in
`tools/kore/src/platform/live-locks.ts` reads two lock variables:
`KORE_PLATFORM_CHART_LOCK` names the `platform-charts.lock.json`, fetched with
`kore local fetch-lock --output <platform-charts.lock.json> --newest-on-main`,
and `KORE_PLATFORM_TEMPLATE_LOCK` names the `template-images.lock.json`, fetched
with `gh release download --pattern template-images.lock.json --dir <directory>`.
Among the live suites, only `tools/kore/src/platform/gateway.live.spec.ts`
(`test:live:gateway`) reads them today, through `platformUpLive`. `kore local up`
takes both locks as CLI flags, not from those variables, and `nightly.sh`
exports the variables for the suites.

**Gap:** no live proof yet that every constraint audits clean; the OPA
authorizer has no audit mode.

## Where Argo CD owns the constraint

Argo CD owns each constraint where `platform-argocd-delivery` is on. Local, nonprod, prod and vps have that flag on. When Helm shows `kore-config-delivery` as deployed, `kore platform up` does not apply the constraint file. The change reaches the cluster in five steps:

1. Merge the promotion or rollback pull request to `main`.
2. The chart publish on `main` packages the constraint as a new chart. Its version holds a hash of the files, so each edit makes a new version.
3. A new platform chart lock names the new chart digest.
4. `kore platform up --environment <name> --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>` moves the chart digest in the Argo CD Application.
5. Argo CD syncs the Application and applies the constraint. Prune is off.

As the last check, read the live `enforcementAction` of the constraint. Run `kubectl --context <context> get <kind>.constraints.gatekeeper.sh <name> --output json`, and read `spec.enforcementAction` in the output. The context is `k3d-kore-local` for local, `kore-nonprod` for nonprod, `kore-prod` for prod, and `kore-vps` for vps.

Local takes the chart lock of `main`. Wait until the charts-main job of the merge commit has finished. Then run `kore local fetch-lock --output <platform-charts.lock.json> --commit <merge-sha>`. Check that the printed `commit` is the merge commit or a later one. Local takes the template lock from the latest release: `gh release download --pattern template-images.lock.json --dir <directory>`. Then pass both locks to `kore platform up --environment local`.

Nonprod, prod and vps refuse a chart lock that is not signed at a version tag, `vX.Y.Z`. For these environments, cut a release after the merge. Then download the chart lock and the template lock of that tag: `gh release download <vX.Y.Z> --pattern platform-charts.lock.json --dir <directory>` and `gh release download <vX.Y.Z> --pattern template-images.lock.json --dir <directory>`. Each environment needs both locks while `platform-argocd-delivery` is on.

Without a new lock, `kore platform up` changes nothing for the constraint, because the chart digest does not move. Where `platform-argocd-delivery` is off, `kore platform up` applies the constraint file itself.

No run has shown this path yet. The repository has no promotion record yet.

## Rollback

For nonprod, prod and vps, an Argo CD constraint rollback needs a merge and a release, so it takes as long as a release takes.

A policy change that blocks legitimate work is reverted, not bypassed:

1. `kore policy rollback <constraint> --environment local` sets one constraint
   back to `dryrun` and keeps its evidence (or `git revert` the promotion pull
   request, or set `trust.mode: warn` for image admission).
2. For a constraint, merge the revert, then apply it as in [Where Argo CD owns the constraint](#where-argo-cd-owns-the-constraint). For `trust.mode`, `kore platform up --environment local --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>` applies the revert directly, because kore owns that component.
3. `kore platform status --environment local` confirms readiness.

**Nonprod and prod.** Today a rollback reaches kore-nonprod and kore-prod in two hops. The first hop is `kore platform up`, which carries the digest pin on both environments. The second hop is Argo CD, which syncs the Application after it. Prune is false, so an object that Argo CD already created stays after a revert. No git path removes one constraint object today. Track the gap in [A git path removes one constraint object on kore-nonprod and kore-prod while Argo CD prune stays off](https://github.com/corekraft/kore/issues/6746).

The offline suites above must pass on the reverted tree. The OPA authorizer
fails closed when unavailable, so a broken bundle denies traffic until the
chart is reverted.
The Gatekeeper rollback is tested offline and by the live round trip above, which
has not run yet (plan Step 15, "Policy and identity changes have tested rollback
procedures"). The OPA bundle rollback is still untested live.

## Emergency exemptions

**Gap:** no time-bounded or audited exemption mechanism exists. The levers are
repository changes, which are reviewed and journaled:

- Add the namespace to a constraint's `exemptNamespaces` (Gatekeeper), with the
  reason and the removal in the same pull request or a tracked follow-up.
- List a namespace under `enrollmentExemptions` in the environment overlay with
  its reason (image admission); `kore validate` requires a non-empty reason.
- Set `trust.mode: warn` for the image policy (see
  [signing and keys](signing-and-keys.md#break-glass-recovery)).

Never edit constraints or webhook configurations by hand: the next
`kore platform up` reverts a managed object, and the edit is in no journal.
