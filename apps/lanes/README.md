# Lanes service

The Lanes service runs the Lanes application: work structured to live, with claims, weights, requests, rules, the owner digest and the lanes view. This folder holds its first slice, which is the application class, its configuration and the route `GET /health`.

## Test command

Run the tests from this folder:

```sh
./gradlew test
```

The command exits 0 when every test passes. Later tickets use this command.

## Stack choice

The service follows the decision [Run the BFF on the JVM with the Java agent and a build-time AOT cache](../../docs/domains/golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md) and the Undercurrent service in `apps/undercurrent/bff`:

- Kotlin 2.4 on the JVM, built with Gradle 9.9.3 through the Gradle wrapper.
- Spring Boot 4.1 for the web routes, actuator and security. The database is not connected yet, so the datasource auto-configuration is excluded in `application.yaml`.
- Tests use JUnit 5 and AssertJ from `spring-boot-starter-test`, and start the app on a random port.

## Routes

| Method | Path | Token | Response |
|---|---|---|---|
| GET | `/health` | none | 200 with the body `{"status":"ok"}` |
| GET | `/probe/read` | bearer token with the scope `read` | 200 with the body `{"status":"ok"}`; 401 with the code `unauthorized` when the token is missing or unknown; 403 with the code `forbidden` when the token lacks `read`; 404 while the flag `lanes-claims` is off |
| GET | `/events/stream?product=<slug>` | bearer token with the scope `read`; the header `Last-Event-ID` is optional | 200 as a stream of server-sent events, one per slot-free, wake or state-too-old event of the product after `Last-Event-ID`, each with its id; 400 with the code `bad-request` when the product is missing or not a slug, or `Last-Event-ID` is not a whole number of zero or more; 401 with the code `unauthorized`; 403 with the code `forbidden` when the token lacks `read`; 404 while the flag `lanes-weights` is off |
| GET | `/queues/{product}` | bearer token with the scope `read` | 200 with the queue of the product in the fields `product`, `leaves`, `version`, `missingLabels` and `roundAgeSeconds` (the age of the round of GitHub reads that the answer shows; Lanes reads GitHub once for each product in five minutes), with each open leaf that the envoy has not ordered after the ordered leaves and each open leaf that lacks a shape label or a rank label in `missingLabels`, and with the empty list and version 0 when no order is stored; 400 with the code `bad-request` when the product is not a slug of lower-case letters, digits and hyphens; 401 without a token; 403 without the scope; 404 while the flag `lanes-weights` is off; 503 with the code `not-enabled` when the flag `lanes-claims` is off, or with the code `github-unavailable`, `too-many-blockers`, `page-limit` or `issue-not-found` when Lanes cannot read the open leaves or labels of the product |
| PUT | `/weights/{product}` | bearer token with the scope `set-weight`, and the `Idempotency-Key` header | 204 with no body; 400 with the code `bad-request` when the product is not a slug, or when the `Idempotency-Key` header or body is refused or the `Idempotency-Key` already completed for another weight change, with the code `weight-invalid` when the weight is not a whole number of zero or more, with the code `reason-invalid` when the reason is longer than 200 characters, or with the code `reason-refused` when the reason holds a token or a path; 401 with the code `unauthorized`; 403 with the code `forbidden` when the token lacks `set-weight`; 404 while the flag `lanes-weights` is off; 409 with the code `version-stale` when the version is not current |
| GET | `/slots` | bearer token with the scope `read` | 200 with the fields `total`, `usedByWorkers` and `version`; `usedByWorkers` counts open claims with the role `worker` and leaves out claims with the role `envoy` or `lane-lead`; 401 with the code `unauthorized`; 403 with the code `forbidden` when the token lacks `read`; 404 while the flag `lanes-weights` is off; 503 with the code `not-enabled` when the flag `lanes-claims` is off, or with the code `no-durable-store` when the claim store is not available |
| PUT | `/slots` | bearer token with the scope `set-weight`, and the `Idempotency-Key` header | 204 with no body; 400 with the code `bad-request` when the `Idempotency-Key` header or the body is refused, when the total is not a whole number of zero or more, or when the `Idempotency-Key` already completed for another slots change, with the code `reason-invalid` when the reason is longer than 200 characters, or with the code `reason-refused` when the reason holds a token or a path; 401 with the code `unauthorized`; 403 with the code `forbidden` when the token lacks `set-weight`; 404 while the flag `lanes-weights` is off; 409 with the code `version-stale` when the version is not current |
| PUT | `/queues/{product}` | bearer token with the scope `order-queue`, and the `Idempotency-Key` header | 200 with the stored order in the fields `product`, `leaves` and `version`; 400 with the code `bad-request` when the `Idempotency-Key` header or the body is refused, or when the `Idempotency-Key` already completed for another order; 401 without a token; 403 with the code `forbidden` when the token lacks `order-queue` or the caller is not the envoy of the product; 404 while the flag `lanes-weights` is off; 409 with the code `version-stale` when the version is not current; 422 with the code `queue-foreign-leaf` when a leaf belongs to another product; 503 with the code `not-enabled` when the flag `lanes-claims` is off, or with the code `credential-absent`, `github-unavailable`, `too-many-blockers` or `issue-not-found` when Lanes cannot read the product label of a leaf |
| GET | `/lanes` | a signed-in session | 200 with the title, the product names and one line per product, with five stations and a dot for each request; 302 to `/login` with no session; 404 while the flag `lanes-view` is off, with or without a session |
| GET | `/lanes/{product}` | a signed-in session | 200 with the page of the product; 404 with the code `product-unknown` when the catalog does not hold the product; 302 to `/login` with no session; 404 while the flag `lanes-view` is off, with or without a session |
| POST | `/requests` | bearer token with the scope `write-request-state` | 201 with the new request in the state `received`; 200 with the same request for a repeat of the same source link, and no new row; 400 with the code `bad-request` when the body is refused; 401 without a token; 403 without the scope; 404 while the flag `lanes-requests` is off |
| GET | `/requests` | bearer token with the scope `read` | 200 with the requests, narrowed by the query parameters `product` and `state`; 400 with the code `bad-request` when a filter is refused; 401 without a token; 403 without the scope; 404 while the flag `lanes-requests` is off |
| GET | `/requests/{key}` | bearer token with the scope `read` | 200 with the request; 404 with the code `request-not-found` when no request has the key; 401 without a token; 403 without the scope; 404 while the flag `lanes-requests` is off |
| GET | `/claims` | bearer token with the scope `read` | 200 with the claims in the field `claims`, narrowed by the query parameters `open`, `leaf` and `product`; with `leaf`, the list is newest first; 400 with the code `bad-request` when a filter is refused; 401 without a token; 403 without the scope; 404 while the flag `lanes-claims` is off; 503 with the code `no-durable-store` when the claim store is not available, or with the port's code when GitHub does not give the issues |
| GET | `/claims/{key}` | bearer token with the scope `read` | 200 with the claim; 401 without a token; 403 without the scope; 404 with the code `claim-not-found` when no claim has the key, or while the flag `lanes-claims` is off; 503 with the code `no-durable-store` when the claim store is not available |
| POST | `/claims` | bearer token with the scope `make-claim`, and the `Idempotency-Key` header | The body has `leaf` and `role`. 201 when created; 200 for the same `Idempotency-Key` and the same holder, or for the open claim of the same holder on the leaf and role, with no second sandbox; 400 with the code `bad-request` when the body or the `Idempotency-Key` header is refused; 401 without a token; 403 without the scope; 404 while the flag `lanes-claims` is off; 409 with the code `leaf-already-claimed` when another holder or role holds this leaf, `request-id-reused` when this `Idempotency-Key` belongs to another holder or a different request, or `sandbox-key-conflict` on a key conflict; 422 with the code `leaf-not-eligible`, the field `reason` and the next text when the leaf is not eligible; 502 with the code `sandbox-waiting`, `sandbox-token-refused`, `sandbox-starts-off`, `sandbox-action-failed`, `sandbox-ask-refused`, `sandbox-ask-failed`, `sandbox-ask-unavailable`, `sandbox-ask-bad-answer` or `agent-runtime-base-url-absent` when agent-runtime refuses the sandbox ask; 503 with the code `no-durable-store` when the claim store is not available, the GitHub port's refusal code when GitHub does not give the leaf or its pull requests, or `credential-absent` when the agent-runtime token of the Lanes service client is absent |
| POST | `/next-claim` | bearer token with the scope `make-claim`, and the `Idempotency-Key` header | 201 when the product's turn grants the next eligible leaf, where Lanes skips leaves without the label `product-<product>` when it selects a leaf; the label read and the claim insert are two steps, so a label change between them is a known limit; 200 with the open claim of this sandbox when the same holder already holds one, which may belong to another product, without a check of its product label, or with the first claim of the same `Idempotency-Key` after that claim ends; 400 with the code `bad-request` when the body or the `Idempotency-Key` header is refused; 401 without a token; 403 without the scope; 404 while the flag `lanes-weights` is off; 409 with the code `not-your-turn` and the field `nextProduct` (null when the product has no weight above zero, has no eligible unclaimed leaf, or has no queued leaf with the label `product-<product>`, with a next step to set that label on the queued leaf) when it is not this product's turn, with the code `leaf-already-claimed` and a next step to call POST /next-claim again with a new `Idempotency-Key`, which skips claimed leaves, when another claim holds the leaf, with the code `leaf-already-claimed` and a next step to use another sandbox with a new `Idempotency-Key`, or to ask that holder to give the claim back with `POST /claims/{key}/give-back` and then send the request again with a new `Idempotency-Key`, when another holder holds the open claim of this sandbox, because Lanes keeps this refusal for the `Idempotency-Key`, so the same key gets this 409 again after the give-back and the same key with another sandbox gets 409 `request-id-reused`, with the code `leaf-product-changed` and a next step to call POST /next-claim again with a new `Idempotency-Key`, which skips leaves without the label of the product, before a new grant when the chosen leaf no longer has the label of the product after Lanes selected it, or with the code `request-id-reused` and a next step to send a new `Idempotency-Key` for a different product or sandbox when this `Idempotency-Key` was already used for a different request; 503 with the code `no-durable-store` when the claim store is not available, with the code `not-enabled` when the flag `lanes-claims` is off, or with the GitHub port's refusal code, including `page-limit`, when GitHub does not give a leaf or the open leaves |
| POST | `/claims/{key}/give-back` | bearer token with the scope `make-claim` | 200 with the claim; 400 with the code `bad-request` when the body is refused; 401 without a token; 403 without the scope; 404 with the code `claim-not-found` when no claim has the key, or while the flag `lanes-claims` is off; 409 with the code `claim-already-ended` when the claim already ended with a different reason |
| POST | `/claims/{key}/end` | bearer token with the scope `write-request-state` | The body has `reason`, either `merged` or `sandbox-gone`. 200 with the claim ended with that reason; a repeat with the same reason returns 200 with the same claim and writes no new end row; 400 with the code `bad-request` when the body or reason is refused; 401 without a token; 403 without the scope; 404 with the code `claim-not-found` when no claim has the key; 404 with no body while the flag `lanes-claims` is off; 409 with the code `claim-already-ended` when the claim already ended with a different reason; 503 with the code `no-durable-store` when the claim store is not available |
| GET | `/pull-requests/linked-issues` | bearer token with the scope `read` | 200 with the field `pullRequests`, the open pull requests with the issues they link; the query `product=<slug>` keeps only the pull requests that link an issue with the label `product-<slug>`; 401 with the code `unauthorized` when the token is missing or unknown; 403 with the code `forbidden` when the token lacks `read`; 404 while the flag `lanes-claims` is off; 503 with the port's code when GitHub does not give the pull requests |
| GET | `/lanes/{product}/record` | bearer token with the scope `read-lane-record` and the claim `kore_product` of the product | 200 with the lane record of the product; 404 with the code `lane-record-not-found` when the record does not exist; 401 without a token; 403 with the code `forbidden` when the token lacks the scope, or its `kore_product` claim is missing, is not one string or names another product; 404 with no body while the flag `lanes-lane-records` is off; 503 with the code `no-durable-store` when the data source is not available |
| PUT | `/lanes/{product}/record` | bearer token with the scope `write-lane-record` and the claim `kore_product` of the product, and the `Idempotency-Key` header | 200 with the updated lane record; 413 with the code `text-too-large` when the brief or state exceeds 32768 bytes; 400 with the code `bad-request` when the brief or state is empty or the `Idempotency-Key` header or body is refused, or with the code `text-refused` when the brief or state contains a secret pattern; 401 without a token; 403 with the code `forbidden` when the token lacks the scope, or its `kore_product` claim is missing, is not one string or names another product; 404 while the flag `lanes-lane-records` is off; 409 with the code `version-stale` when the version is not current; 503 with the code `no-durable-store` when the data source is not available |

The requests live in memory, and the digest history is empty. A restart loses every request and starts each product's counter again at 1, so a repeat of a source link after a restart creates a new request with a key that was already used. The flag `lanes-requests` must stay off until a durable store holds the requests and the digest history.

The lane records are stored in the database when the flag `lanes-lane-records` is on and the data source is available. The brief and state are limited to 32768 bytes each. Lanes keeps completed Idempotency-Keys with their results in the database. A restart with the flag on restores the records and the completed Idempotency-Keys with their results from the database. A caller reads and writes only the lane of the product named by the token claim `kore_product`. Lanes refuses a read or a write when the claim is missing, is not one string, or names another product. The claim is not a grant: the scope stays necessary. Lanes never takes the product from `kore_suborg` or from the request.

The product names come from the keys of the current weights, so a product whose weight is zero stays listed. The weights live in memory, so the names are gone after a restart until a weight is set again. The redirect leads to `/login`, which no route serves yet: the sign-in client waits for an answer from Identity. The lines come from GitHub issues with the label `lanes:request` that `GitHubRequestSource` reads while the flag `lanes-view` is on.

## Platform token validation

The service accepts bearer tokens from the realm platform. The tokens must be signed by the platform and hold the scopes that each route requires. The service validates each token with the settings `LANES_PLATFORM_ISSUER` and `LANES_PLATFORM_JWK_SET_URI`:

- `LANES_PLATFORM_ISSUER`: the issuer name in the token. The service refuses each token when this setting is empty.
- `LANES_PLATFORM_JWK_SET_URI`: the URL of the JSON Web Key Set that the issuer publishes. The service uses this URL to fetch the keys that signed the token and check the signature. The service refuses each token when this setting is empty or the URL is unreachable.

The service also refuses a token that lacks an expiry claim, an `azp` claim (the client), or a `sub` claim (the subject), or when the token's audience does not hold `lanes`. The token's scope claim holds the scopes that this token grants. The lane record routes read the claim `kore_product`, which holds one product slug, and refuse the call when that claim is missing, is not one string or names another product.

## Agent-runtime caller

The service gets the caller for agent-runtime from a projected ServiceAccount token. It exchanges the projected token at the realm platform token URL and returns the access token with the caller id from `azp` and the suborg from `kore_suborg`. The source reads these settings:

- `lanes.agent-runtime.token-file`: the file that holds the projected token. The source reads this file on each request.
- `lanes.agent-runtime.token-url`: the URL of the realm platform token endpoint.
- `lanes.agent-runtime.client-id`: the client id of the Lanes service client.
- `lanes.agent-runtime.token-connect-timeout`: the connect timeout of the token request, default 2 seconds.
- `lanes.agent-runtime.token-request-timeout`: the request timeout of the token request, default 10 seconds.

When a setting is blank, the file is missing or blank, or the token exchange fails, the source returns no caller. Lanes then refuses the sandbox ask with the code `credential-absent` and sends no ask. The source never logs the projected token, the client assertion or the access token. When the exchange fails, the source logs the cause and the fix at WARN and logs no token value.

## GitHub credential

The service reads the credential `lanes-github` at start-up. The chart injects it in one of two ways:

- `LANES_GITHUB`, an environment variable, when `lanes.github.credential-file` is unset.
- The file at `lanes.github.credential-file`, when that property is set. The file takes the place of the variable.

While the flag `lanes-claims` is off, the service answers from the fake GitHub port and reads no credential. The port is chosen on the first call made while the flag is on: the real GitHub adapter when the credential is present, otherwise a port that reads the open leaves with no credential and refuses every other GitHub call with the code `credential-absent`. The refusal names the reference `lanes-github` and the variable, and holds no value. The choice holds until the service restarts. A missing credential also writes one log line with the same names. A configured file that cannot be read stops the start-up.

A route that this table does not list is denied until a later ticket permits it. The route `/probe/read` is a placeholder that the claims routes replace.

## Database configuration

The service stores claims in a PostgreSQL database when the property `spring.datasource.url` is set. The database connection requires three properties: `spring.datasource.url`, `spring.datasource.username` and `spring.datasource.password`. When these are not set, the service starts without a durable store; the route `/claims` returns 404 when the flag is off, and 503 when the flag is on. The migrate command creates the database schema. Its class is `dev.kore.lanes.migration.MigrateKt`, in `apps/lanes/src/main/kotlin/dev/kore/lanes/migration/Migrate.kt`.

## App flags

The platform mounts the state of the service's flags at `/etc/kore/flags`, as the file `flags.json`. The setting `lanes.flags.state-file` names the path, which defaults to `/etc/kore/flags/flags.json`. The file is one JSON object of flag name to boolean, such as `{"lanes-claims": true}`. A flag is on only when the file sets it to `true` and the flag manifest declares it. The service re-reads the file at most every 30 seconds, so a change takes effect with no restart.

A missing or unreadable file, or a file that is not a JSON object, reads every flag off. A value that is not a JSON boolean reads only its own flag off. Each cause writes one log line that names the file and the fix.

The state file of the app is `infra/environments/<env>/flags/lanes.json`. The activation path of the platform writes it, and so does the decider, through a pull request that the judge merges. Do not write it by hand on a platform. To set or correct a flag, ask the decider. When Lanes cannot read the file, check the `/etc/kore/flags` mount, which the platform renders from that file. On a local run only, write the file at its path yourself ([An app declares its flags and the platform holds their state](../../docs/domains/app-flags/decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)).

## Shadow comparison command

The comparison command reads open bd claims and open claims of the claims API, and prints each difference or explained leaf without writing to either side. Its class is `dev.kore.lanes.shadow.LanesShadowKt`, in `apps/lanes/src/main/kotlin/dev/kore/lanes/shadow/LanesShadow.kt`. Start it with the options:

- `--api <base-url>`: the base URL of the claims API. It must use `https`, except `http://localhost` and `http://127.0.0.1` for a local API. The environment variable `LANES_API_BASE` sets the same value.
- `--token-file <path>`: the file that holds the bearer token for the claims API. The environment variable `LANES_TOKEN_FILE` sets the same value.
- `--bd <database>`: the path of the bd database to read. Optional.
- `--explained <path>`: the file with one explained difference on each line, as `<leaf> <reason>`. Optional.

Each `bd` process and each request to the claims API has 10 seconds, from its start to the last byte. If a `bd` process does not end in that time, the command ends it and each child process that one of its checks found, and refuses with the `bd` command name and the way to rerun `lanes-shadow`. The command looks for child processes every 50 milliseconds while `bd` runs. A child process that no check finds can stay, for example when its parent ended before the next check. If the claims API does not finish its answer in that time, the command refuses with the URL and the way to rerun `lanes-shadow`.

## Layout

- `src/main/kotlin/dev/kore/lanes/Application.kt` holds the application class.
- `src/main/resources/application.yaml` holds the configuration.
- `src/test/kotlin/dev/kore/lanes/` holds the tests.

Nothing deploys this service yet, so the route changes no running behaviour.
