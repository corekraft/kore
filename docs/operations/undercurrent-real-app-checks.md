# Undercurrent real app checks

How to check that the real Undercurrent board app runs on `kore-nonprod` and `kore-prod`.
The real app is the second level in the map [Wayfinder: Undercurrent up on kore-prod and kore-nonprod today](https://github.com/corekraft/kore/issues/5108).
The public name is the third level. The first level is the service up, with no board. Its checks are in the [Undercurrent level 1 checks](https://github.com/corekraft/kore/blob/issue-5108-level1-runbook/docs/operations/undercurrent-level-1-checks.md) page, on its branch.

**Status: written from source. No check on this page has run on kore-nonprod or kore-prod.**
Each command names its source file, or this page labels it an assumption.
A result that you did not see is not a pass.

## Open decisions

- **Where the public name runs.** The public name checks test `undercurrent.platform.corekraft.ca`. The map places the public name out of scope. The [Undercurrent on corekraft.ca Plan](../../infra/plans/23-undercurrent-on-corekraft.md) places it on kore-vps. This page keeps those checks for kore-prod, each with a precondition. The lead decides.
- **A test tile on the production board.** The tile check writes a tile to the board on kore-prod, and it restarts the BFF. The lead decides whether to run that check on kore-prod.
- **The app contract.** The tile route, the write header, the session cookie and the board page belong to the Undercurrent app repository. That repository is not in this checkout. Each line that depends on it is an assumption.
- **Sign-in on nonprod and prod.** The flag `golden-path-signin` is off in both overlays. The sign-in check cannot pass until it is on. The lead decides when.
- **The board shell.** The route `/` goes to the frontend, not to the BFF. The board shell loads without sign-in, and only the BFF routes refuse a request with no session. The lead decides whether the shell must refuse a request with no session too.
- **The public domains and the public path.** The names lead proposes the domains `corekraft.ca` for prod and `nonprod.corekraft.ca` for nonprod. The owner has not accepted the proposal. The names lead also proposes the public path: an ingress host on kore-epyc, and a static listener behind the flag `external-gateway-static-listener`. The flag is not in the flag catalog yet. The lead decides the run-time values and the public path.

## Set the variables

Set these variables for each run. The commands below use them.

```
export CTX=kore-prod
export NS=undercurrent--prod
export HOST=undercurrent.platform.corekraft.ca
```

For nonprod, set `CTX=kore-nonprod`, `NS=undercurrent--nonprod` and `HOST=undercurrent.platform.nonprod.corekraft.ca`.

- Verified by source: the namespace. The [ApplicationSet template](../../infra/charts/golden-path-delivery/templates/applicationset.yaml) builds the namespace as the service name, two dashes, and the environment, when suborg tenancy is off.
- Verified by source: the context names. Each [environment overlay](../../infra/environments/prod/environment.yaml) names its `kubeContext`.
- Verified by source: the host shape, `<service>.<organization>.<domain>`, from the [sign-in target](../../tools/kore/src/testing/golden-path-signin-target.ts).
- Assumption: the domains `corekraft.ca` on prod and `nonprod.corekraft.ca` on nonprod. The [platform domain decision](../domains/names-certificates/decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md#amendment-2026-12-12-nonprod-and-prod) proposes them, and the owner has not accepted it. The prod and nonprod overlays hold `kore.internal`, and the run-time value `KORE_PLATFORM_DOMAIN` overrides it. This checkout does not show that value.

## Argo CD applications

Run this command:

```
kubectl --context "$CTX" --namespace argocd get applications.argoproj.io --output custom-columns=NAME:.metadata.name,SYNC:.status.sync.status,HEALTH:.status.health.status
```

Expected result: the rows `golden-path-undercurrent` and `service-records` each read `Synced` and `Healthy`.

Precondition: main does not deliver the Undercurrent record to prod. The [Undercurrent record](../../infra/services/undercurrent.yaml) lists only `local`. The wiring pull request in the map adds prod.

- Verified by source: the names and the status paths, from the [Argo CD readiness check](../../tools/kore/src/platform/readiness-argocd.ts).
- Assumption: the wiring pull request lands before this check runs.

## Internal name port-forward

Use this port-forward only for the internal name. The public name checks do not use it.
Run this command in its own terminal, and leave it running:

```
kubectl --context "$CTX" --namespace kore-system port-forward service/kore-gateway-istio 8443:443
```

Expected result: a line such as `Forwarding from 127.0.0.1:8443 -> 443`.

- Verified by source: the prod Gateway is `kore-gateway` in `kore-system`, from the [prod overlay](../../infra/environments/prod/environment.yaml).
- Assumption: the Service name `kore-gateway-istio`. The level 1 page names it, and this page does not confirm it on kore-prod.

## App images

Precondition: the app image lock applies only when the flag `golden-path-app-images` is on. That flag applies to local and vps only, in the [flag catalog](../../infra/catalog/flags.yaml). The trust check needs the flag `app-image-trust`, which also skips prod. The `appSubjects` list is absent from the [prod image policy](../../infra/environments/prod/values/image-policy.yaml). The `kore images lock` command refuses to write a lock while that flag is off, so no lock exists on prod today. Until both change, the delivery keeps the template images.

Print the lock digests. The lock is in the state folder of the kore checkout. Git ignores that folder.

```
jq -r '.services.undercurrent.components | to_entries[] | "\(.key) \(.value.repository)@\(.value.digest)"' .kore/state/environments/prod/app-images.lock.json
```

Expected result: two lines, one for `frontend` and one for `bff`. Each reads `<repository>@sha256:<64 hex characters>`.

- Verified by source: the lock path, from the [environment state path](../../tools/kore/src/runtime/environment-state.ts) and the [lock reader](../../tools/kore/src/images/app-image-lock.ts). The keys `components.frontend` and `components.bff` come from the same reader.
- Assumption: the lock holds an entry named `undercurrent`. The `kore images lock` command writes it.

Compare the frontend pod image with the lock:

```
diff <(jq -r '.services.undercurrent.components.frontend | "\(.repository)@\(.digest)"' .kore/state/environments/prod/app-images.lock.json) <(kubectl --context "$CTX" --namespace "$NS" get pods --selector app.kubernetes.io/name=undercurrent-frontend --output jsonpath='{.items[*].spec.containers[?(@.name=="frontend")].image}' && echo)
```

Compare the BFF pod image with the lock:

```
diff <(jq -r '.services.undercurrent.components.bff | "\(.repository)@\(.digest)"' .kore/state/environments/prod/app-images.lock.json) <(kubectl --context "$CTX" --namespace "$NS" get pods --selector app.kubernetes.io/name=undercurrent-bff --output jsonpath='{.items[*].spec.containers[?(@.name=="bff")].image}' && echo)
```

Expected result: no output from either `diff`. Each pod image equals its lock entry, digest included.

- Verified by source: the container names `frontend` and `bff`, and the image form `<repository>@<digest>`, from the [workload template](../../infra/charts/golden-path-workload/templates/workload.yaml).
- Assumption: that the pods run the image from the lock, because the flag is off on prod today.

Check that no pod runs a template image. The template images are the static frontend and the Kotlin BFF, from the [release workflow](../../.github/workflows/release.yaml).

```
kubectl --context "$CTX" --namespace "$NS" get pods --output jsonpath='{.items[*].spec.containers[*].image}' | grep -c '/templates/'
```

Expected result: `0`. A higher count means a pod still runs a template image.

Verify the signature of each image. Set the three variables first, then run the command once for each image.

```
export COMMIT="$(jq -r '.services.undercurrent.commit' .kore/state/environments/prod/app-images.lock.json)"
export IMAGE="<the frontend or the bff reference from the lock, with its digest>"
export SUBJECT="<the trusted subject that appSubjects names in the prod image policy>"
cosign verify --certificate-identity "$SUBJECT" --certificate-oidc-issuer https://token.actions.githubusercontent.com --certificate-github-workflow-repository corekraft/kore --certificate-github-workflow-sha "$COMMIT" "$IMAGE"
```

Expected result: exit status `0`, and no error line. The subject takes the form `https://github.com/corekraft/kore/.github/workflows/app-images.yml@<40 hex characters>`.

- Verified by source: every flag in the command except `--certificate-github-workflow-repository`, from the [app image verify module](../../tools/kore/src/images/app-image-verify.ts). The module refuses any subject that does not match the form above. The module takes the repository flag from the Service record, which names `corekraft/undercurrent`, so the module does not match this command for that flag.
- Verified by source: the signing workflow `app-images.yml`, from the [app images workflow](../../.github/workflows/app-images.yml).
- Assumption: the source repository is `corekraft/kore`, the repository of the signing workflow `app-images.yml`.
- Live run, nonprod only: on the nonprod bff image, `corekraft/kore` passed and `corekraft/undercurrent` failed, with the subject in the nonprod image policy. No prod image has been run, so the repository value has no prod proof.

## Migrations

Precondition: the migration Job renders only when the feature `app-delivery` is on. That feature applies to local, vps and managed-example only, in the [flag catalog](../../infra/catalog/flags.yaml). No migration Job exists on prod today.

Check that the migration Job completed:

```
kubectl --context "$CTX" --namespace "$NS" get job undercurrent-migrate --output jsonpath='{.status.conditions[?(@.type=="Complete")].status}'
```

Expected result: `True`.

- Verified by source: the Job name `<service>-migrate`, from the [migration template](../../infra/charts/golden-path-workload/templates/migration.yaml).
- Assumption: the Job reports a `Complete` condition, as Kubernetes Jobs do.

Read the Flyway history table. Get the primary database pod first:

```
PRIMARY="$(kubectl --context "$CTX" --namespace "$NS" get pods --selector cnpg.io/cluster=undercurrent-db,cnpg.io/instanceRole=primary --output name)"
```

Then read the history table from the database `app`:

```
kubectl --context "$CTX" --namespace "$NS" exec "$PRIMARY" --container postgres -- psql --username postgres --dbname app --command 'SELECT * FROM schema_migrations ORDER BY 1;'
```

Expected result: at least one row. Each row has `success` set to `t`. A row with `f` is a failed migration.

- Verified by source: the database name `app`, from the [PostgreSQL composition](../../infra/apis/postgresql/compositions/local.yaml).
- Verified by source: the table name `schema_migrations`, from the [BFF template migration code](../../templates/kotlin-bff/src/main/kotlin/dev/kore/bff/migration/Migrate.kt). The template sets the table name. Flyway's default name is `flyway_schema_history`.
- Assumption: the pod label is correct.
- Assumption: the container name is `postgres`.
- Assumption: a local login as `postgres` needs no password.
- Assumption: the Undercurrent app keeps the template's table name.

## Claim and secrets

Precondition: the claim renders only when the flag `golden-path-databases` is on. That flag applies to local, vps and managed-example only, in the [flag catalog](../../infra/catalog/flags.yaml). Until it is on, no claim and no secrets exist on prod.

Check that the claim is Ready:

```
kubectl --context "$CTX" --namespace "$NS" get postgresqlinstances.platform.kore.dev undercurrent-db --output jsonpath='{.status.conditions[?(@.type=="Ready")].status}'
```

Expected result: `True`.

Check that both secrets exist. The command prints names only, never values:

```
kubectl --context "$CTX" --namespace "$NS" get secret undercurrent-db-connection undercurrent-db-app --output name
```

Expected result: two lines, `secret/undercurrent-db-connection` and `secret/undercurrent-db-app`.

- Verified by source: the claim kind, group and version, from the [PostgreSQLInstance definition](../../infra/apis/postgresql/definitions/postgresqlinstance.yaml).
- Verified by source: the connection Secret `<claim>-connection`, which the [PostgreSQL composition](../../infra/apis/postgresql/compositions/local.yaml) writes.
- Assumption: CloudNativePG writes the Secret `undercurrent-db-app` for the cluster `undercurrent-db`. The composition names it as the password Secret.

## Pods and probe paths

Precondition: the pods exist only after Argo CD delivers the app. See the Argo CD check above.

Wait for the frontend and BFF pods to be Ready:

```
kubectl --context "$CTX" --namespace "$NS" wait --for=condition=Ready pod --selector app.kubernetes.io/name=undercurrent-frontend --timeout=5m
kubectl --context "$CTX" --namespace "$NS" wait --for=condition=Ready pod --selector app.kubernetes.io/name=undercurrent-bff --timeout=5m
```

Expected result: one line for each command, `condition met`.

- Verified by source: the labels, from the [workload template](../../infra/charts/golden-path-workload/templates/workload.yaml).
- Assumption: the exact output text of `kubectl wait`.

Print the frontend probe paths. The readiness path and the liveness path must each read `/healthz`:

```
kubectl --context "$CTX" --namespace "$NS" get deployment undercurrent-frontend --output jsonpath='{.spec.template.spec.containers[?(@.name=="frontend")].readinessProbe.httpGet.path}{"\n"}{.spec.template.spec.containers[?(@.name=="frontend")].livenessProbe.httpGet.path}{"\n"}'
```

Expected result: `/healthz` on two lines.

Print the BFF probe paths:

```
kubectl --context "$CTX" --namespace "$NS" get deployment undercurrent-bff --output jsonpath='{.spec.template.spec.containers[?(@.name=="bff")].readinessProbe.httpGet.path}{"\n"}{.spec.template.spec.containers[?(@.name=="bff")].livenessProbe.httpGet.path}{"\n"}'
```

Expected result on prod: `/actuator/health` on two lines. The sub-paths `/actuator/health/readiness` and `/actuator/health/liveness` apply only when the flag `golden-path-safety-defaults` is on. That flag applies to local, vps and managed-example only.

- Verified by source: the frontend path `/healthz` in the [static frontend nginx config](../../templates/static-frontend/nginx.conf).
- Verified by source: the BFF paths and the safety switch, in the [workload template](../../infra/charts/golden-path-workload/templates/workload.yaml).

The BFF health does not check the database. The [Kotlin BFF README](../../templates/kotlin-bff/README.md) states that the database is not part of `/actuator/health`. A passing BFF health proves that the process answers. It does not prove that the database answers. The tile check tests the database through the tile write. That result depends on the app contract, which is an assumption.

## Sign-in

Run the checks in this order. The sign-in check passes first. Then the public route opens. Run the sign-in check before the one real page check and before the public HTTPS check.

Precondition: the flag `golden-path-bff-shared-session` stays off in nonprod and prod, and the Organization canary is not delivered. The flag applies to local, vps and managed-example only, in the [flag catalog](../../infra/catalog/flags.yaml), so it is off on both. The canary is an owner statement. Its record is in the [nonprod overlay](../../infra/environments/nonprod/organizations/canary.json), and this checkout does not show whether kore applies it.

Precondition: the flag `golden-path-signin` is off in nonprod and prod today. Both the [nonprod overlay](../../infra/environments/nonprod/environment.yaml) and the [prod overlay](../../infra/environments/prod/environment.yaml) hold it at `false`. With it off, the BFF serves no `/api/whoami` route, and this check cannot pass. The flag turns on only through `harness flag activate`, after a recorded live-run outcome ([AGENTS.md](../../AGENTS.md)).

Request the sign-in start route with no session. Its redirect must name the Keycloak host:

```
curl --silent --include --max-redirs 0 "https://$HOST/oauth2/authorization/golden-path"
```

Expected result: the first line reads `HTTP/2 302`. The `location:` header starts with `https://keycloak.corekraft.ca/realms/platform` on prod, or `https://keycloak.nonprod.corekraft.ca/realms/platform` on nonprod.

- Verified by source: the start route `/oauth2/authorization/golden-path`, from the [sign-in target](../../tools/kore/src/testing/golden-path-signin-target.ts). The callback route `/login/oauth2/code/golden-path` is the Keycloak client's redirect URI, from the [workload template](../../infra/charts/golden-path-workload/templates/workload.yaml).
- Verified by source: the Keycloak host is `keycloak.<domain>`, and the issuer is `https://<Keycloak host>/realms/platform`, from the [golden path delivery](../../tools/kore/src/platform/golden-path-delivery.ts). The host names above follow from the domains in the variables section, which are assumptions.
- Assumption: the 302 redirects to the issuer's authorization endpoint, and its `location:` header names the Keycloak host. The source tests do not assert it.

Request the signed-in probe with no session:

```
curl --silent --include --max-redirs 0 "https://$HOST/api/whoami"
```

Expected result: the first line reads `HTTP/2 302`. The path of the `location:` header is `/oauth2/authorization/golden-path`, on the host itself. The body does not contain `signedIn`. This first redirect does not name Keycloak. The BFF sends the request to its own start route, and the start route sends it to Keycloak.

- Verified by source: the probe route `/api/whoami`, from the [sign-in target](../../tools/kore/src/testing/golden-path-signin-target.ts). Its signed-in body is `{"signedIn":true}`, from the [whoami controller](../../templates/kotlin-bff/src/main/kotlin/dev/kore/bff/signin/WhoamiController.kt).
- Verified by source: the 302 to `/oauth2/authorization/golden-path`, and the body with no `signedIn`, from the [sign-in flow test](../../templates/kotlin-bff/src/test/kotlin/dev/kore/bff/signin/SigninFlowTest.kt).

Sign in with a browser, then see the board:

1. Open `https://$HOST/oauth2/authorization/golden-path` in a private browser window.
   - Verified by source: the [sign-in check program](../../tools/kore/src/testing/signin-program.ts) starts at this route.
2. The Keycloak sign-in form opens on the Keycloak host. It has a username field, a password field and a sign-in button.
   - Verified by source: the program waits for the Keycloak host and for the elements `#username`, `#password` and `#kc-login`.
3. Enter the username and password of a platform account, and submit the form.
   - Assumption: a platform account exists for you.
4. The browser returns to `https://$HOST/`, and the board shows.
   - Verified by source: the program waits for the browser to reach the host after sign-in.
   - Assumption: the board page is the one at `/`. The app repository holds it, and this checkout does not.
5. Open `https://$HOST/api/whoami` in the same window. It reads `{"signedIn":true}`.
   - Verified by source: the response body, from the [whoami controller](../../templates/kotlin-bff/src/main/kotlin/dev/kore/bff/signin/WhoamiController.kt).

The sign-in check passes when both `curl` results match and the browser reaches the board.

## Anonymous visitor

The owner accepts a public shell and a public board. The [home page sign-in advisor decision](https://github.com/corekraft/kore/issues/5108#issuecomment-7667966137) records this acceptance. A visitor with no session gets the shell at `/`. The board reads at `GET /api/tiles` and `GET /api/events` stay public, because the board is a public 16x16 colour grid with no personal data.

The sign-in redirect is a step that the browser runs in JavaScript. The server does not redirect the visitor. The write routes refuse an anonymous visitor. A write to `/api/tiles` or `/api/events` with no session and no token gets `401`, in every flag state. The advisor decision states this rule.

### Browser check

Precondition: the flag `golden-path-signin` is on in the environment. The sign-in section above explains why it is off today.

Open this address in a private browser window:

```
https://$HOST/
```

Expected result: the browser ends on the Keycloak sign-in form of the realm `platform`. The address starts with `https://keycloak.corekraft.ca/realms/platform` on prod, or `https://keycloak.nonprod.corekraft.ca/realms/platform` on nonprod. The form has a username field and a password field.

Pass: the browser ends on that form. Take a screenshot of the running page, from the host, in a browser. The owner rule requires that screenshot as the proof for this check.

- Verified by source: the Keycloak host and the realm follow the sign-in section above.
- Assumption: the shell at `/` holds the JavaScript that starts the sign-in. The app repository holds it, and this checkout does not.

### Curl check without JavaScript

Request the home page with no session. Curl runs no JavaScript:

```
curl --silent --include --max-redirs 0 "https://$HOST/"
```

Expected result: the first line reads `HTTP/2 200`. The body is the shell page. The response has no `location:` header.

Pass: the first line reads `HTTP/2 200`, and the body is the shell.

Known limit of the redirect: this check proves only that the shell loads for an anonymous visitor. It does not prove the redirect. The redirect runs in JavaScript, and curl runs no JavaScript. So this check sees the shell and never sees the sign-in. A `200` here does not show that sign-in happens. Use the browser check for that.

- Decided: the advisor decision states that the redirect is a JavaScript step.
- Assumption: the shell markup. The app repository holds it, and this checkout does not.

### Anonymous POST check, nonprod only

Run this check on nonprod only. Never run it on prod. Set the variables for nonprod first.

Precondition: the change that refuses anonymous writes is live on nonprod. Before that change, the BFF accepts an anonymous write and stores the tile on the nonprod board. Do not run this check before then.

Send a write with no session and no token. The prober writes with its own token, and this check sends none:

```
curl --silent --include --request POST "https://$HOST/api/tiles" --header 'Content-Type: application/json' --data '{"x":3,"y":4,"color":"#1E90FF"}'
```

Expected result: the first line reads `HTTP/2 401`. The response has no `location:` header.

Pass: the first line reads `HTTP/2 401`, and the response has no `location:` header. Any other status fails the check. A `403` means a valid identity without the write right, and this check sends no identity. A `200`, `201` or `302` means the BFF accepted the anonymous write.

- Decided: the advisor decision sets the `401` status and the rule of no redirect. This checkout holds no gate code, so no run has shown the status yet.
- Assumption: the write route `/api/tiles` and its body shape. The app repository holds them.

## One real page

Precondition: the sign-in check above has passed. The public route opens only after it. The public name needs the external path. The flags `external-dns`, `external-gateway`, `service-listener-sets` and `platform-hostname-ownership` are off on prod. The [Undercurrent on corekraft.ca Plan](../../infra/plans/23-undercurrent-on-corekraft.md) places the public name on kore-vps.

Request the board page:

```
curl --silent --show-error --include "https://$HOST/"
```

Expected result: the first line reads `HTTP/2 200`. The body is the board page.

- Verified by source: the public host. The [Undercurrent on corekraft.ca Plan](../../infra/plans/23-undercurrent-on-corekraft.md) names the prod host. The `$HOST` variable comes from the variables section.
- Assumption: the board page markup. The app repository holds it, and this checkout does not.

## A tile survives a BFF restart

Precondition: the tile write needs a signed-in session. The [Undercurrent plan](../../infra/plans/21-undercurrent.md) says signed-in people place tiles. The [Kotlin BFF README](../../templates/kotlin-bff/README.md) names the session cookie `SESSION`. This check writes a real tile on the prod board. See the open decisions above.

Read the session cookie from a signed-in browser. The command reads it without printing it:

```
read -rs SESSION
```

Write one tile, at x 3 and y 4, in color `#1E90FF`:

```
curl --silent --show-error --include --request POST "https://$HOST/api/tiles" --header 'Content-Type: application/json' --header 'X-Undercurrent-Write: 1' --cookie "SESSION=$SESSION" --data '{"x":3,"y":4,"color":"#1E90FF"}'
```

Expected result: a success status, and the tile in the response body.

Read the board:

```
curl --silent --show-error --cookie "SESSION=$SESSION" "https://$HOST/api/tiles"
```

Expected result: the board lists the tile at x 3 and y 4, in color `#1E90FF`.

Restart the BFF and wait for it:

```
kubectl --context "$CTX" --namespace "$NS" rollout restart deployment undercurrent-bff
kubectl --context "$CTX" --namespace "$NS" rollout status deployment undercurrent-bff --timeout=5m
```

Expected result: `deployment "undercurrent-bff" successfully rolled out`.

Read the board again, with the same command as before:

```
curl --silent --show-error --cookie "SESSION=$SESSION" "https://$HOST/api/tiles"
```

Expected result: the same tile, at x 3 and y 4, in color `#1E90FF`.

- Verified by source: the header name, the path `/api` and the cookie name, from the app contract. The contract is not in this checkout.
- Assumption: the write route `/api/tiles`, the write header `X-Undercurrent-Write: 1`, the success status, the JSON shape of the board, and the `rollout status` text.

## Public HTTPS and its certificate

Precondition: the sign-in check has passed, and the public name needs the same path as the one real page check. The staging issuer fails this check, as the next paragraph explains.

Request the page with verbose output. The command does not skip the certificate check:

```
curl --verbose --output /dev/null "https://$HOST/"
```

Expected result: the verbose output has `SSL certificate verify ok.` and `HTTP/2 200`. The command has no `--insecure`.

Read the issuer and the dates from the certificate:

```
openssl s_client -connect "$HOST:443" -servername "$HOST" < /dev/null 2>/dev/null | openssl x509 -noout -issuer -subject -dates
```

Expected result: the issuer names Let's Encrypt. The subject is `CN = ` followed by the value of `HOST`. The output has a `notBefore` date and a `notAfter` date, and the `notAfter` date is in the future.

The staging issuer fails this check. The staging issuer `letsencrypt-staging` uses the Let's Encrypt staging server. Its certificate chain is not trusted, so `curl` reports `SSL certificate problem`.

- Verified by source: the staging and production ACME servers, from the [platform certificate values](../../infra/charts/platform-certificate/values.yaml).
- Assumption: the issuer text in the `openssl` output, and the exact `curl` error text for the staging issuer.

## Certificate and ClusterIssuer

Precondition: the ClusterIssuer `letsencrypt-production` comes from the flag `acme-issuers`. That flag applies to vps only, in the [flag catalog](../../infra/catalog/flags.yaml). No such ClusterIssuer exists on prod today.

Check the ClusterIssuer. It names the production server and reads Ready:

```
kubectl --context "$CTX" get clusterissuer letsencrypt-production --output jsonpath='{.spec.acme.server}{"\n"}{.status.conditions[?(@.type=="Ready")].status}{"\n"}'
```

Expected result: `https://acme-v02.api.letsencrypt.org/directory` on the first line, and `True` on the second.

- Verified by source: the production server, from the [platform certificate values](../../infra/charts/platform-certificate/values.yaml). The [vps platform config](../../infra/environments/vps/values/platform-config.yaml) selects this issuer.
- Assumption: the Ready condition path on the ClusterIssuer.

Check the Certificate for the public name. The listener set names its secret `<service>-external-<hash>-tls`:

```
kubectl --context "$CTX" --namespace "$NS" get certificates.cert-manager.io --output jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.spec.secretName}{"\t"}{.spec.issuerRef.name}{"\t"}{.status.conditions[?(@.type=="Ready")].status}{"\n"}{end}'
```

Expected result: one row whose secret name starts with `undercurrent-external-`, whose issuer is `letsencrypt-production`, and whose Ready column is `True`.

- Verified by source: the secret name pattern, from the [service listener sets template](../../infra/charts/golden-path-workload/templates/service-listener-sets.yaml).
- Assumption: cert-manager creates a Certificate object with that secret name.

## Record the result

For each check, write three things: the command, the output line that you saw, and pass, fail or precondition.
Mark a check as a precondition when its flag or ticket is still open, and name it.
Do not copy a Secret value, a session cookie, a key or a token into the report. Do not read the key `tls.key`.

If you started the port-forward in its own terminal, press Ctrl+C in that terminal. A later `curl` to the internal name fails to connect.

## Sources

- [Wayfinder: Undercurrent up on kore-prod and kore-nonprod today](https://github.com/corekraft/kore/issues/5108), the map.
- [Undercurrent level 1 checks](https://github.com/corekraft/kore/blob/issue-5108-level1-runbook/docs/operations/undercurrent-level-1-checks.md), on its branch. This page reuses its Argo CD and port-forward commands.
- [Undercurrent on corekraft.ca Plan](../../infra/plans/23-undercurrent-on-corekraft.md) and [Undercurrent Plan](../../infra/plans/21-undercurrent.md).
- The [sign-in target](../../tools/kore/src/testing/golden-path-signin-target.ts), the [sign-in check program](../../tools/kore/src/testing/signin-program.ts), the [sign-in flow test](../../templates/kotlin-bff/src/test/kotlin/dev/kore/bff/signin/SigninFlowTest.kt) and the [whoami controller](../../templates/kotlin-bff/src/main/kotlin/dev/kore/bff/signin/WhoamiController.kt).
- The [workload template](../../infra/charts/golden-path-workload/templates/workload.yaml), the [migration template](../../infra/charts/golden-path-workload/templates/migration.yaml) and the [service listener sets template](../../infra/charts/golden-path-workload/templates/service-listener-sets.yaml).
- The [app image verify module](../../tools/kore/src/images/app-image-verify.ts), the [app image lock reader](../../tools/kore/src/images/app-image-lock.ts) and the [flag catalog](../../infra/catalog/flags.yaml).
