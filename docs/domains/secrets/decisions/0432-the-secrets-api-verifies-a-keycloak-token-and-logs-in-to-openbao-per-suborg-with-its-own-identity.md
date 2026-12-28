---
status: proposed
scope: secrets
summary: The secrets API runs as one small HTTP server that the Secrets product owns, behind the flag secrets-api. It verifies a Keycloak realm token and maps one group or client to one suborg. It logs in to OpenBao per request with its own Kubernetes identity and a role per suborg. Its DELETE route is meant to remove every version of a secret, but the service role gives no delete. Only the removal role of each suborg deletes a service secret for good. The credentials role deletes the metadata of worker credentials, and the server refuses each DELETE until a check proves a restorable backup of that version.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0432: The secrets API verifies a Keycloak token and logs in to OpenBao per suborg with its own identity

Source: [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369#issuecomment-7984485172), and [request(secrets): the secret of an agent client reaches the namespace keycloak from the Secrets API](https://github.com/corekraft/kore/issues/8512#issuecomment-7984486752).

Refines:

- [Application secrets never enter git, not even encrypted](0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md). Values enter the platform only through the API that this record names.
- [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md). This record adds the login per suborg that the path relies on.
- [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](0351-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md). Point 12 of that record gives each suborg one worker-credential role for its writes. This record splits that role into two roles: the worker role, which writes only grant names that begin with `made-up-` and has no delete, and the credentials role, which writes, lists and removes worker credentials.

## Context

The secrets API takes an application value in a request body. It writes the value to OpenBao, and it answers names and versions only. Until now the handler, the token verifier and the OpenBao store existed as code behind the flag `secrets-api`, and no process served them. The API has no route that deletes a secret. An agent client's secret needs one, because the Keycloak namespace stores it under the same API.

## Decision

1. **One process.** A small HTTP server that the Secrets product owns serves the handler. Its code lives in `tools/kore/src/security/secrets-*`. Its image and chart live in `apps/secrets-api`. The server stays behind the flag `secrets-api`, which is off in every overlay.
2. **The caller.** The server verifies a token of the Keycloak realm `platform`: its signature, its issuer, its expiry and its own audience. The server's configuration holds a table. The table maps a verified group or client to exactly one suborg and to its read or write roles. The server refuses a token that matches no row, and a token that matches two rows.
3. **The OpenBao login.** For each request the server logs in through OpenBao's Kubernetes auth. It presents its own projected ServiceAccount token, with the audience `openbao`, to the role `secrets-api-<suborg>`. The OpenBao token lives 60 seconds and carries no default policy.
4. **The OpenBao policies and roles.** A Secrets OpenTofu stack declares, for each suborg in an input list, the roles below with one policy each. Each role binds the ServiceAccount of the API, and each token carries its own policy alone:
   - `secrets-api-<suborg>`, audience `openbao`. It allows create and update on `kore-suborgs/data/<suborg>/*`. It allows read and list on the metadata of `<suborg>`, and update on its soft-delete and undelete paths. It allows no delete and no read of a value.
   - `secrets-api-removal-<suborg>`, audience `openbao-real-values`, which the API does not use. It allows delete on `kore-suborgs/metadata/<suborg>/*`, and no read of a value.
   - `secrets-api-credentials-<suborg>`, audience `openbao-real-values`, which the API does not use. It allows create and update on `secret/data/kore-workers/<suborg>/*`, list on the folder `secret/metadata/kore-workers/<suborg>/`, and delete on `secret/metadata/kore-workers/<suborg>/*`. It allows update on the soft-delete and undelete paths of that folder. It allows no read of a value.
   - `secrets-api-workers-<suborg>`, audience `openbao`. It allows create and update on `secret/data/kore-workers/<suborg>/made-up-*`, and nothing else.

   Removing a suborg from the list removes its roles.
5. **The DELETE route.** `DELETE /v1/suborgs/<suborg>/secrets/<service>/<name>` is meant to remove every version of the secret. The service role gives no delete. Only the removal role `secrets-api-removal-<suborg>` may delete a service secret for good. The credentials role also has delete, on `secret/metadata/kore-workers/<suborg>/*`, for worker credentials only. That grant stays, because the credentials role must be able to remove a worker credential. The server also refuses each DELETE until a check proves a restorable backup of that version. The caller takes no value. The caller sends an `If-Match` header with the current version number. A missing header answers 428. A version that does not match answers 412. So do the value `*` and a secret that has no current version. The server reads the current version from the KV v2 metadata before it deletes. Its answer names the secret only. It waits for the same three first-value facts as a write. The gate refuses before any call, so its refusal says that nothing was deleted. A failed version read answers 502 with a fixed message that says nothing was deleted. A failed delete answers 502 with a fixed message that says the store did not confirm the delete, so the secret may or may not be deleted. That message tells the caller to list the secrets before it sends the delete again.
   A person who deletes reads the current version first, with the list call `GET /v1/suborgs/<suborg>/secrets`. Each secret in its answer lists its versions, and the highest one is the current version. No identity code calls DELETE. The gate checks that each fact is recorded. It does not check the age of a drill or whether a snapshot holds the version to delete, so those checks are still to be built.

## Why

- A Keycloak group maps to a suborg in one table that the owner reads. No caller can name a suborg in a value.
- A login per suborg means that OpenBao holds a role for each suborg. Its policy names each suborg's path and no other.
- Short tokens, with no default policy, keep a leaked OpenBao token useful for a minute.
- A worker credential can spend money. So only a person writes one, and the worker role gives each suborg one login for those writes. Its own policy keeps the worker grants apart from the service paths: the service policy gives no right below `kore-workers`, and the worker policy names no service path.
- The `made-up-` prefix narrows the worker role to the grant names that the rule allows. A write of any other name below the suborg's worker folder gets no policy path, so OpenBao refuses it.
- The credentials role writes, lists and removes worker credentials. It takes the audience `openbao-real-values`, which the API's own token does not carry, so a token of the API cannot log in to it.
- The service role gives no delete. A delete removes every version, so a caller of the service role cannot remove a secret for good. Only the removal role deletes service secrets for good. The credentials role also deletes, but only the metadata of worker credentials.

## Refused

- **Forward the caller's token to OpenBao's JWT auth.** It is the strongest option, because OpenBao would also check the suborg and the server would hold no login. The decision refuses it for now: no claim on main names a suborg, and the repository configures no JWT auth. It is the next hardening step.
- **One standing token, or a token that creates child tokens.** It reaches every suborg until someone revokes it.
- **A ServiceAccount for each suborg, with tokens that the server requests.** It has the same reach, and it adds a cluster right.
- **One role with one wide policy.** It is not least-role.
- **The Kore API, the portal, the flag service or the credential provider as the process.** Each is another product's code, and its charter records no accepted decision for it.
- **The kore CLI writes to OpenBao.** Values enter only through the API.

## Consequences

- **Residual risk, accepted.** The server's ServiceAccount can log in to each listed role. So the server's suborg check is the only separation between suborgs for writes. The record below accepts the same risk.

  [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](0351-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md)

- **A late delete is narrowed, not closed.** The `If-Match` check refuses a delete that names an older version. It does not close the late delete, for two reasons. The metadata delete takes no check-and-set, so a write between the read of the version and the delete is still removed. Version numbers start at 1 again after a full delete, so an old `If-Match` can match a secret that was created again under the same name. The procedure of [feat(identity): an agent client reads its secret from the keycloak-secrets store of the Secrets API](https://github.com/corekraft/kore/pull/8517) names DELETE, so its caller must now send `If-Match`.
- **PUT takes no starting version yet, so a late PUT is open.** A second try of an older write can become the current value, because the write names no version it replaces. This record does not close that risk.
- **Before the flag `secrets-api` goes on, PUT requires a starting value.** The same write checks it. A first write states that no version exists. The flag stays off until that check is built.
- **A version number alone does not close the late PUT.** Version numbers start at 1 again after a full delete, so an old number can match a secret that was created again under the same name. Use a value that never comes back, as DELETE does with `If-Match`, or name what stays open.
- **A caller that someone writes now must expect this requirement.** Once the check exists, each PUT must carry the starting value that the check names.
- **The server refuses each DELETE for now.** It removes nothing until a check proves a restorable backup of that version. No such check exists. Before that check can pass, `If-Match` must carry a value with no second use.
- Other products own parts of the wiring: the image build, the deploy wiring in the environment overlays, and the gates in the flag catalog. Those need requests to their owners. This record changes none of them.
- A live proof on kore-nonprod also needs OpenBao's memory-only seal and the secret mount and Kubernetes auth method of the OpenTofu vault config. Neither is on main at the time of this record.
- No pod can use the audience `openbao-real-values` today, because no chart mounts a token with that audience.
- No real value goes in before a proven restore.
- This record applies nothing and turns no flag on.
