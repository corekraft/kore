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
- Spring Boot 4.1 for the web routes, actuator and security. Spring Boot's datasource and session auto-configuration are excluded in `application.yaml`. The service builds its own data source only when the setting `lanes.database.url` is set; see [Database](#database).
- Tests use JUnit 5 and AssertJ from `spring-boot-starter-test`, and start the app on a random port.

## Routes

| Method | Path | Token | Response |
|---|---|---|---|
| GET | `/health` | none | 200 with the body `{"status":"ok"}` |
| GET | `/probe/read` | bearer token with the scope `read` | 200 with the body `{"status":"ok"}`; 401 with the code `unauthorized` when the token is missing or unknown; 403 with the code `forbidden` when the token lacks `read`; 404 while the flag `lanes-claims` is off |
| POST | `/claims` | bearer token with the scope `make-claim`, and the header `Idempotency-Key` | 201 with the claim for a new key; 200 with the same claim for a repeat of a key; 409 with the code `leaf-already-claimed`; 400 with the code `bad-request` when the header is missing, blank or longer than 64 characters, or the key opened a claim for another leaf, sandbox or role; 404 while the flag `lanes-claims` is off, and when no database is set |

## Database

The claims routes and the claim store need a PostgreSQL database. Set these settings to turn them on:

- `lanes.database.url`: the JDBC URL. Without it the service starts with no claim store, and `POST /claims` answers 404.
- `lanes.database.username`: the database user.
- `lanes.database.password`: the password, which the chart passes from the secrets store as the environment variable `LANES_DATABASE_PASSWORD`. Never write it into git.

At start-up the service runs the migrations in `db/migration`, which the build copies from `migrations/`.

The `Idempotency-Key` header is the request ID of the claim store. The caller sends a new key for each new request and the same key on each retry of that request. A key is kept only with the claim it opened (201), so a retry of that key returns the claim, also after the claim has ended. A new key from the same sandbox and role that already hold the open claim on the leaf gets that claim back with 200, and that key is not kept. Until the follow-up ticket that stores each completed request lands, a late retry of such a key can open a new claim after the claim has ended.

## GitHub credential

The service reads the credential `lanes-github` at start-up. The chart injects it in one of two ways:

- `LANES_GITHUB`, an environment variable, when `lanes.github.credential-file` is unset.
- The file at `lanes.github.credential-file`, when that property is set. The file takes the place of the variable.

While the flag `lanes-claims` is off, the service answers from the fake GitHub port and reads no credential. The port is chosen on the first call made while the flag is on: the real GitHub adapter when the credential is present, otherwise a port that refuses every GitHub call with the code `credential-absent`. The refusal names the reference `lanes-github` and the variable, and holds no value. The choice holds until the service restarts. A missing credential also writes one log line with the same names. A configured file that cannot be read stops the start-up.

Every route that the security configuration does not permit is denied. The routes `/admissions/*`, `/weights/*` and `/claims` are permitted there and check their own bearer token and scope. The route `/probe/read` is a placeholder that the claims routes replace.

## Layout

- `src/main/kotlin/dev/kore/lanes/Application.kt` holds the application class.
- `src/main/resources/application.yaml` holds the configuration.
- `src/test/kotlin/dev/kore/lanes/` holds the tests.

Nothing deploys this service yet, so the route changes no running behaviour.
