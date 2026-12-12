# Undercurrent level 1 checks

How to check that Undercurrent is up at level 1 on `kore-nonprod` and `kore-prod`.
Level 1 means that the service is up. It does not mean that the board app runs.
The plan is [Undercurrent up on kore-prod and kore-nonprod today](https://github.com/corekraft/kore/issues/5108).

**Status: written from source. No check on this page has run on kore-nonprod or kore-prod.**
For each expected result, this page names the source that shows it, or it marks the result as an assumption.
A result that you did not see is not a pass.

## What level 1 proves

Run four checks, in this order:

- **Argo CD check.** Argo CD delivers the Undercurrent records. Each Application reports Synced and Healthy.
- **Pods check.** The frontend and BFF pods are Ready.
- **Claim check.** The PostgreSQL claim is Ready. Level 1 has no database, so the claim is absent until its flag is on. See the claim check.
- **HTTPS check.** One HTTPS answer comes through a port-forward, with a certificate check.

Level 1 runs with an empty database and no backup. The decision is
[May kore-prod run level 1 with an empty database and no backup?](https://github.com/corekraft/kore/issues/5112).
The name is internal. This page does not check a tailnet name or a public name. The decision is
[Does a port-forward prove that Undercurrent answers on a name today?](https://github.com/corekraft/kore/issues/5113).

## Before you start

- You need cluster-admin on the cluster. Each command names its context.
  Use `kore-nonprod` for nonprod and `kore-prod` for prod. Both names come from `kubeContext` in the
  [nonprod overlay](../../infra/environments/nonprod/environment.yaml) and the
  [prod overlay](../../infra/environments/prod/environment.yaml).
  For prod, replace the context name. The namespace is `undercurrent--prod`.
- The map requires the lease file `~/lanes/nonprod.lease` for each live run on kore-nonprod.
- **The wiring change is not on main.** Undercurrent reaches nonprod and prod through a wiring change
  in the map's critical path. On main today:
  - The Undercurrent record `infra/services/undercurrent.yaml` lists only `local` in `spec.environments`.
  - The flag `undercurrent-delivery` applies to `local` and `vps` only. See the [flag catalog](../../infra/catalog/flags.yaml).
  - The flag `in-cluster-ca` applies to `vps` and `managed-example` only. No ClusterIssuer `kore-local-ca` exists for nonprod or prod.
  - The flag `golden-path-databases` applies to `local`, `vps` and `managed-example` only.
  - The flag `platform-shared-gateway` is not set in either overlay.

  Until the wiring change lands and its flags are on, the Argo CD, pods and HTTPS checks fail on nonprod and prod.
  The claim check reports no claim. Do not record a pass for any check until you see its result.

## Argo CD check

The ApplicationSet in the [golden-path delivery chart](../../infra/charts/golden-path-delivery/templates/applicationset.yaml)
names each Application `golden-path-<service>`. For Undercurrent, the name is `golden-path-undercurrent`.
The Application `service-records`, in the [records template](../../infra/charts/golden-path-delivery/templates/service-records.yaml),
delivers the Undercurrent record. Both Applications live in the `argocd` namespace.

Run this command:

```
kubectl --context kore-nonprod --namespace argocd get applications.argoproj.io --output custom-columns=NAME:.metadata.name,SYNC:.status.sync.status,HEALTH:.status.health.status
```

Expected result: the table lists `golden-path-undercurrent` and `service-records`, and each row reads `Synced` and `Healthy`.
Other rows show other Applications. Read only the two Undercurrent rows.

- Verified by source: the resource name, the namespace and the two status paths, from the
  [Argo CD readiness check](../../tools/kore/src/platform/readiness-argocd.ts).
- Assumption: both rows exist on nonprod today. Main does not yet deliver them. See the preconditions.

## Pods check

The namespace is `undercurrent--nonprod`. The ApplicationSet builds this name from the Undercurrent name and the environment,
because suborg tenancy is off. The Deployments are `undercurrent-frontend` and `undercurrent-bff`.
Their pods carry the labels `app.kubernetes.io/name=undercurrent-frontend` and `app.kubernetes.io/name=undercurrent-bff`,
from the [workload template](../../infra/charts/golden-path-workload/templates/workload.yaml).
The selectors leave out the migration pods.

Run these two commands:

```
kubectl --context kore-nonprod --namespace undercurrent--nonprod wait --for=condition=Ready pod --selector app.kubernetes.io/name=undercurrent-frontend --timeout=5m
kubectl --context kore-nonprod --namespace undercurrent--nonprod wait --for=condition=Ready pod --selector app.kubernetes.io/name=undercurrent-bff --timeout=5m
```

Expected result: one line for each pod, such as `pod/undercurrent-frontend-<hash> condition met`.
A failure prints `no matching resources found` when a pod does not exist.
It prints `timed out waiting for the condition` when a pod is not Ready within five minutes.

- Verified by source: the namespace, the Deployment names and the labels.
- Assumption: the exact output text of `kubectl wait`.
  The `--for=condition=Ready` form is the one that [the app readiness check](../../tools/kore/src/app/readiness.ts) uses.

## Claim check

The kind is `PostgreSQLInstance`. Its group is `platform.kore.dev`, and its version is `v1alpha1`,
from the [PostgreSQLInstance definition](../../infra/apis/postgresql/definitions/postgresqlinstance.yaml).
The claim name is `undercurrent-db`, the name in the Undercurrent record's `databases` list.

Level 1 has no database. A claim exists only when the flag `golden-path-databases` is on.
While the flag is off, the delivery renders no claim, so no claim exists.
That is the level 1 state, not a failure. The gate is in the
[derived delivery values](../../tools/kore/src/platform/golden-path-delivery-derived.ts).

Run this command:

```
kubectl --context kore-nonprod --namespace undercurrent--nonprod get postgresqlinstances.platform.kore.dev undercurrent-db --output jsonpath='{.status.conditions[?(@.type=="Ready")].status}'
```

Expected result with the flag off: `Error from server (NotFound)`. This is level 1 with no database.
Expected result with the flag on: `True`.

- Verified by source: the kind, the group, the version, the claim name and the flag gate.
- Verified by source: the jsonpath form matches the [cluster readiness check](../../tools/kore/src/cluster/readiness.ts).
- Assumption: the wording of the NotFound error.

## HTTPS check

The gateway Service for the Istio class is `kore-gateway-istio` in `kore-system`. Its port 443 is the shared listener port,
from the [gateway Service name](../../tools/kore/src/platform/gateway-class-change.ts).
A port-forward does not use a LoadBalancer address, so the servicelb setting of k3s does not affect it.
The decision is [How does a client reach the internal Gateway on k3s with servicelb off?](https://github.com/corekraft/kore/issues/5116).

### Confirm the Service

Run this command:

```
kubectl --context kore-nonprod --namespace kore-system get service kore-gateway-istio
```

Expected result: one row named `kore-gateway-istio`. This page does not assume the TYPE column value.

### Start the port-forward

Run this command, and leave it running:

```
kubectl --context kore-nonprod --namespace kore-system port-forward service/kore-gateway-istio 8443:443
```

Expected result: a line such as `Forwarding from 127.0.0.1:8443 -> 443`.

- Assumption: the exact text of the kubectl output.

### Copy the CA certificate

Read only the key `tls.crt`. Never read the key `tls.key`. Never print the whole Secret.

```
mkdir -p "$HOME/undercurrent-level-1"
kubectl --context kore-nonprod --namespace cert-manager get secret kore-local-ca-key-pair --output jsonpath='{.data.tls\.crt}' | base64 --decode > "$HOME/undercurrent-level-1/kore-local-ca.crt"
grep -c 'BEGIN CERTIFICATE' "$HOME/undercurrent-level-1/kore-local-ca.crt"
```

Expected result: the `grep` prints `1`. The file holds the public CA certificate only.

- Verified by source: the Secret name and the namespace, from the [platform certificate values](../../infra/charts/platform-certificate/values.yaml).
  The Secret exists only when the flag `in-cluster-ca` is on.
- Assumption: the key name `tls.crt`. The repository does not read this key for nonprod or prod.
  It is the usual name that cert-manager writes for a CA certificate.

### Send the HTTPS request

```
curl --silent --show-error --include --cacert "$HOME/undercurrent-level-1/kore-local-ca.crt" --resolve undercurrent.platform.kore.internal:8443:127.0.0.1 https://undercurrent.platform.kore.internal:8443/
```

Expected result: a status line, such as `HTTP/2 200`. The output has no `SSL certificate problem` line.

- Verified by source: the host name. The ApplicationSet builds the name `undercurrent.platform.kore.internal`,
  because the flag `record-organization-host` is not on in nonprod, so the platform organization applies.
  See the [ApplicationSet template](../../infra/charts/golden-path-delivery/templates/applicationset.yaml).
- Verified by source: the certificate covers `*.platform.kore.internal`, from the
  [wildcard certificate](../../infra/charts/platform-config/templates/wildcard-certificate.yaml).
- Assumption: the status code `200`. The shared route serves this host only when the flag `platform-shared-gateway` is on.
  This page has not seen the status code.

### Last resort: skip the certificate check

Use this command only when you cannot read the CA file. It skips the certificate check, so it proves no identity.
Record its result in the report, and label it as the fallback.

```
curl --silent --show-error --include --insecure --resolve undercurrent.platform.kore.internal:8443:127.0.0.1 https://undercurrent.platform.kore.internal:8443/
```

## Check the issuer

The HTTPS check needs the ClusterIssuer `kore-local-ca`. It signs the Gateway certificates.
The [CA templates](../../infra/charts/platform-certificate/templates/ca.yaml) create this ClusterIssuer when the flag `in-cluster-ca` is on.

Run this command to see that the issuer exists:

```
kubectl --context kore-nonprod get clusterissuer
```

Expected result: a row named `kore-local-ca`.

Run this command to read its Ready condition:

```
kubectl --context kore-nonprod get clusterissuer kore-local-ca --output jsonpath='{.status.conditions[?(@.type=="Ready")].status}'
```

Expected result: `True`.

- Verified by source: the ClusterIssuer name and the flag that creates it.
- Assumption: that cert-manager reports the Ready condition as `True`.
- Main does not turn on `in-cluster-ca` for nonprod. Expect `Error from server (NotFound)` until the wiring change lands.

## Stop the port-forward

If the port-forward runs in its own terminal, press Ctrl+C in that terminal.
If you started it in the background, run `kill %1` in the same shell, or `kill "$PF_PID"` with the saved process ID.

Expected result: the port-forward stops. A later `curl` fails to connect, with curl exit code 7.

- Assumption: the curl wording and the exit code.

Then remove the CA copy:

```
rm "$HOME/undercurrent-level-1/kore-local-ca.crt"
```

Expected result: no output.

## Record the result

For each check, write the command, the output line that you saw, and pass or fail.
Mark the fallback as a fallback. Do not copy the Secret, any key, or any token into the report.

## Sources

- [Undercurrent up on kore-prod and kore-nonprod today](https://github.com/corekraft/kore/issues/5108), the plan and its decisions.
- [How does a client reach the internal Gateway on k3s with servicelb off?](https://github.com/corekraft/kore/issues/5116), the port-forward decision.
- The research note `docs/research/internal-gateway-reach.md` on the branch `research/internal-gateway-reach`, section 5. It is not on main.
- [ApplicationSet template](../../infra/charts/golden-path-delivery/templates/applicationset.yaml) and [records template](../../infra/charts/golden-path-delivery/templates/service-records.yaml).
- [Workload template](../../infra/charts/golden-path-workload/templates/workload.yaml) and [PostgreSQLInstance definition](../../infra/apis/postgresql/definitions/postgresqlinstance.yaml).
- [CA templates](../../infra/charts/platform-certificate/templates/ca.yaml) and [wildcard certificate](../../infra/charts/platform-config/templates/wildcard-certificate.yaml).
