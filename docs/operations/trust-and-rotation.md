# Trust Roots, Certificate and Secret Rotation, and Identity Incidents

Every trust root the local platform has, who owns it, and how to rotate it.
Use the form `kore ...` for each command. See the [operator guide](../guides/operator.md).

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
passwords and every enrolled pull Secret. No window exists where admission cannot
read signatures. It is resumable
([Rotate the registry credentials with an ordered, resumable command](../domains/images/decisions/0055-registry-credential-rotation.md)). It refuses an
external registry, whose credentials belong to its provider.

## App images workflow identity

Three callers pin `app-images.yml` by its full commit: `.github/workflows/images.yml`,
`.github/workflows/agent-runtime-images.yml` and `.github/workflows/lanes-images.yml`.
Each one calls the app images workflow of our own repository, `corekraft/kore`.
The certificate subject of a signature names that commit.

A caller's pin moves to a commit only after nonprod and local list it. Nonprod
`image-policy` values list it in `trust.appSubjects`. On local, the list is
`appSigners.trust.subjects` instead. The lock and the delivery on local read it,
and so does local admission while `local-app-admission` is on. Prod does not gate
the pin move. Prod lists the commit in its own expand step, before it turns that
caller's images on.

The identity correction commit `bb91b02986f1e1b532c8539f3e4c0ecd833b8a54` is the
pin of `images.yml`. Nonprod lists it in `trust.appSubjects`, so nonprod admission
trusts it. Nonprod `trust.agentRuntimeMirrorSubjects` does not list it, so the
service image mirror does not trust it. Local lists it in
`appSigners.trust.subjects`, beside the older commit, which stays. Prod does not
list it yet, and that does not block the pin of `images.yml`. Prod lists it in
its own expand step, before prod turns that caller's images on.

The service image in the platform mirror has a second list,
`trust.agentRuntimeMirrorSubjects`. Its rule `kore-app-agent-runtime-mirror`
reads the signature at the original repository. The rule renders only while the
flag `agent-runtime-service` is on, so only the nonprod `image-policy` values
set the list today. Prod gets the list in the change that turns the flag on.

The rule reads the signature of the service image only. That image comes from
`agent-runtime-images.yml`. So that caller alone moves both lists in the same
change. Its new commit goes into both lists before its pin moves to it. The
callers `images.yml` and `lanes-images.yml` need only `trust.appSubjects`.

Move the pin in two steps:

1. Add the new commit to `trust.appSubjects` in the nonprod `image-policy` values.
   Add it to `appSigners.trust.subjects` in the local `image-policy` values. For
   `agent-runtime-images.yml` only, also add it to `trust.agentRuntimeMirrorSubjects`
   in the nonprod `image-policy` values. Keep every older commit in each list.
2. Move the pin of each caller once nonprod and local list the commit. A caller
   may move alone. Prod does not block this move. Prod lists the commit in
   `trust.appSubjects` in its own expand step, before it turns that caller's
   images on.

The lists do not shrink in this step. A signature made by an older commit
still names its subject, so it still verifies only while that subject stays
listed.

## Registry certificate and CA

The certificate is valid for ten years. The proxy reads it at start. So
rotation is a deliberate act ([Serve the internal registry over TLS and verify it everywhere](../domains/images/decisions/0058-registry-transport-tls.md)).

**Gap:** no `kore` command rotates it (plan Step 15, "Document trust roots,
certificate rotation, secret rotation, and workload identity incident
response"). The documented sequence is manual.
Delete the
`oci-registry-tls` Secret, and `oci-registry-ca` to replace the CA, in
`kore-registry`. Then run `kore local up --environment local`. It reissues the
certificate, redistributes the CA to the ConfigMap and the node, and reapplies
trust. Then restart the proxy with `kubectl --context kore-local --namespace kore-registry
rollout restart deployment/oci-registry`. `kore platform status` reports a
degraded `registry-trust` row while the CA is missing. The admission gate stays
closed meanwhile.

## Gateway certificate and host CA

cert-manager renews `Certificate/kore-local` itself. To replace the host CA,
run `mkcert -uninstall` and `mkcert -install` outside Kore. Delete the
`kore-local-tls` Secret. Then rerun `kore local up --environment local`. Then
`kore trust install --environment local` re-trusts the CA on the host.
**Gap:** Kore does not test a CA replacement. It only installs the mkcert CA
before it configures the Gateway (plan Step 15, same item as above).

## Application secrets

Secrets reach applications through External Secrets from SOPS-encrypted
documents; plaintext never touches disk or git ([Deliver secrets through External Secrets from encrypted sources](../domains/secrets/decisions/0009-encrypted-secrets-through-external-secrets.md),
[`infra/environments/local/secrets/README.md`](../../infra/environments/local/secrets/README.md)).

- **Reference API token:** generated by `kore local up`, stored with owner-only
  permissions at `.kore/state/environments/<environment>/reference-api-token`. Kore creates the cluster's source
  Secret once, and no other checkout overwrites it ([One owner for the token source; rotation rolls consumers](../domains/secrets/decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md)).
  To rotate, run `kore secrets sync --environment local --rotate --yes`, then
  `kore local up --environment local`. The API pods restart onto the new value.
  Kore first waits for External Secrets to materialize the new token. If it
  cannot, Kore fails and names the ExternalSecret.
- **Other secrets:** edit the `*.enc.yaml` document with `sops`, then run
  `kore secrets sync --environment local`.
- **SOPS age recipient:** `.sops.yaml` holds the recipient. Replace it, re-encrypt
  each document with `sops updatekeys`, and rerun `kore secrets sync`. **Gap:**
  (plan Step 15, same item as above) no `kore` command re-encrypts documents or rotates the recipient, and
  `kore data export` refuses the placeholder recipient
  `AGE-RECIPIENT-MUST-BE-CONFIGURED`.

## Workload identity incident response

Follow these steps when you suspect a thief has a ServiceAccount token or identity:

1. **Contain.** `kore app down <name> --environment local` removes only the
   workload release. Rerunning is safe. The resources release and the data stay.
   The workload chart holds the ServiceAccount, so `down` deletes it too.
2. **Invalidate.** `kore app up <name> --environment local` creates a new
   ServiceAccount. The old identity's tokens stop working, and Istio
   authorization bound to the old principal stops matching. Do not delete the
   ServiceAccount with `kubectl` first, because the redeploy owns it.
3. **Review.** Gatekeeper's `KoreWorkloadIdentity` constraint audits workloads
   on the namespace default ServiceAccount. Read its violations with
   `kubectl --context kore-local get koreworkloadidentity kore-workload-identity
--output yaml`. The OPA authorizer logs its decisions with masked fields.
4. **Confirm.** `kore app status <name> --environment local` reports the
   release and whether admission has a degraded state.

**Gap:** no `kore` command revokes a single identity. No command lists the
principals a ServiceAccount used. Kore does not yet verify live the SPIFFE
principal that OPA receives (plan Step 9).
