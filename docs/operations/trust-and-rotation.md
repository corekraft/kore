# Trust Roots, Certificate and Secret Rotation, and Identity Incidents

Every trust root the local platform has, who owns it, and how to rotate it.
Commands are written as `kore ...` (see the [operator guide](../guides/operator.md)).

## Trust roots

| Root                                   | Owner and location                                                                                                                                                                                                                                                                              | Lifetime                                               |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Image signing key (local)              | `kore-system/kore-local-signing-key` Secret; public half in `cosign-system/kore-local-signing-pub`                                                                                                                                                                                              | the cluster ([signing and keys](signing-and-keys.md))  |
| Release signing identity (managed)     | `trust.subjects` in the environment's `image-policy` values                                                                                                                                                                                                                                     | per release tag                                        |
| Release signing identity (templates)   | `templates.trust.subjects` in the environment's `image-policy` values (its own authority, [Namespaces delivered from git are enrolled in image admission by their creator](../domains/images/decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md)) | per release tag                                        |
| App images workflow identity           | `appSigners.trust.subjects` in the local `image-policy` values, read by the lock and the delivery on local while `app-image-trust` is on, and by local admission only while `local-app-admission` is on; `trust.appSubjects` in the other environments' `image-policy` values                   | per app workflow commit                                |
| Service image signer (platform mirror) | `trust.agentRuntimeMirrorSubjects` in the nonprod `image-policy` values; read only by `kore-app-agent-runtime-mirror`, and only while `agent-runtime-service` is on                                                                                                                             | per app workflow commit                                |
| Registry CA and serving certificate    | cert-manager objects in `kore-registry` (`oci-registry-ca`, `oci-registry-tls`); public CA copied to `cosign-system/kore-registry-ca` and the node's `certs.d`                                                                                                                                  | ten years (`tls.duration` in the `oci-registry` chart) |
| Gateway certificate (local)            | cert-manager `Certificate/kore-local`, issued by the local ClusterIssuer from the mkcert CA                                                                                                                                                                                                     | cert-manager defaults                                  |
| mkcert CA (host)                       | installed by `kore trust install --environment local` into the host trust store                                                                                                                                                                                                                 | mkcert default; removed with `mkcert -uninstall`       |
| Registry push and read credentials     | `kore-registry/oci-registry-credentials` and `oci-registry-auth`; pull Secret `kore-registry-read` per enrolled namespace                                                                                                                                                                       | until rotated                                          |
| SOPS age recipient                     | `.sops.yaml`; the identity stays on the developer's machine                                                                                                                                                                                                                                     | until changed                                          |
| Workload identity                      | Kubernetes ServiceAccounts mapped to Istio SPIFFE principals                                                                                                                                                                                                                                    | per ServiceAccount                                     |

## Registry credentials

`kore registry rotate-credentials --environment local --yes` replaces both
passwords and every enrolled pull Secret without a window where admission cannot
read signatures; it is resumable
([Rotate the registry credentials with an ordered, resumable command](../domains/images/decisions/0055-registry-credential-rotation.md)). It refuses an
external registry, whose credentials belong to its provider.

## App images workflow identity

Two callers pin `app-images.yml` by its full commit: `.github/workflows/images.yml`
and `.github/workflows/agent-runtime-images.yml`. The certificate subject of a
signature names that commit. So the nonprod and prod `image-policy` values must
list the commit in `trust.appSubjects` before a caller's pin moves to it. On
local, the lock and the delivery read `appSigners.trust.subjects` instead, and
so does local admission while `local-app-admission` is on. The local list must
name the commit before a caller's pin moves to it too.

The service image in the platform mirror has a second list,
`trust.agentRuntimeMirrorSubjects`. Its rule `kore-app-agent-runtime-mirror`
reads the signature at the original repository. The rule renders only while the
flag `agent-runtime-service` is on, so only the nonprod `image-policy` values
set the list today. Prod gets the list in the change that turns the flag on.
The two lists move in the same change: a new commit goes into both lists before
a caller's pin moves to it.

Move the pin in two steps:

1. Add the new commit to `trust.appSubjects` in the nonprod and prod
   `image-policy` values, to `trust.agentRuntimeMirrorSubjects` in the
   nonprod values, and to `appSigners.trust.subjects` in the local
   `image-policy` values. Keep every older commit in each list.
2. Move the pin in `.github/workflows/images.yml` and in
   `.github/workflows/agent-runtime-images.yml` to the same commit.

The lists do not shrink in this step. A signature made by an older commit
still names its subject, so it still verifies only while that subject stays
listed.

## Registry certificate and CA

The certificate is valid for ten years and the proxy reads it at start, so
rotation is a deliberate act ([Serve the internal registry over TLS and verify it everywhere](../domains/images/decisions/0058-registry-transport-tls.md)).
**Gap:** no `kore` command rotates it (plan Step 15, "Document trust roots,
certificate rotation, secret rotation, and workload identity incident
response"). The documented sequence is manual: delete the
`oci-registry-tls` Secret (and `oci-registry-ca` to replace the CA) in
`kore-registry`, run `kore local up --environment local` (which reissues,
redistributes the CA to the ConfigMap and the node, and reapplies trust), then
restart the proxy with `kubectl --context kore-local --namespace kore-registry
rollout restart deployment/oci-registry`. `kore platform status` reports a
degraded `registry-trust` row while the CA is missing, which keeps the
admission gate closed.

## Gateway certificate and host CA

cert-manager renews `Certificate/kore-local` itself. To replace the host CA,
run `mkcert -uninstall` and `mkcert -install` (outside Kore), delete the
`kore-local-tls` Secret, and rerun `kore local up --environment local`; then
`kore trust install --environment local` re-trusts the CA on the host.
**Gap:** Kore does not test a CA replacement; it only installs the mkcert CA
before the Gateway is configured (plan Step 15, same item as above).

## Application secrets

Secrets reach applications through External Secrets from SOPS-encrypted
documents; plaintext never touches disk or git ([Deliver secrets through External Secrets from encrypted sources](../domains/secrets/decisions/0009-encrypted-secrets-through-external-secrets.md),
[`infra/environments/local/secrets/README.md`](../../infra/environments/local/secrets/README.md)).

- **Reference API token:** generated by `kore local up`, stored with owner-only
  permissions at `.kore/state/environments/<environment>/reference-api-token`. The cluster's source Secret is
  created once and no other checkout overwrites it ([One owner for the token source; rotation rolls consumers](../domains/secrets/decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md)).
  To rotate, run `kore secrets sync --environment local --rotate --yes`, then
  `kore local up --environment local` so the API pods restart onto the new
  value; kore first waits for External Secrets to materialize the new token and
  fails naming the ExternalSecret if it cannot.
- **Other secrets:** edit the `*.enc.yaml` document with `sops`, then run
  `kore secrets sync --environment local`.
- **SOPS age recipient:** `.sops.yaml` holds the recipient. Replace it, re-encrypt
  each document with `sops updatekeys`, and rerun `kore secrets sync`. **Gap:**
  (plan Step 15, same item as above) no `kore` command re-encrypts documents or rotates the recipient, and
  `kore data export` refuses the placeholder recipient
  `AGE-RECIPIENT-MUST-BE-CONFIGURED`.

## Workload identity incident response

A ServiceAccount token or identity is suspected stolen:

1. **Contain.** `kore app down <name> --environment local` removes only the
   workload release (rerunning is safe; the resources release and data are
   kept). Its ServiceAccount is part of the workload chart, so it is deleted
   with it.
2. **Invalidate.** `kore app up <name> --environment local` creates a new
   ServiceAccount, so the old identity's tokens stop working and Istio
   authorization bound to the old principal stops matching. Do not delete the
   ServiceAccount with `kubectl` first: the redeploy owns it.
3. **Review.** Gatekeeper's `KoreWorkloadIdentity` constraint audits workloads
   on the namespace default ServiceAccount; read its violations with
   `kubectl --context kore-local get koreworkloadidentity kore-workload-identity
--output yaml`. The OPA authorizer decisions are logged with masked fields.
4. **Confirm.** `kore app status <name> --environment local` reports the
   release and whether admission is degraded.

**Gap:** no `kore` command revokes a single identity or lists the principals a
ServiceAccount used; and the SPIFFE principal OPA receives is not yet verified
live (plan Step 9).
