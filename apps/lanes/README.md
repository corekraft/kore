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
| GET | `/lanes` | a signed-in session | 200 with the title, the product names and one line per product, with five stations and a dot for each request; 302 to `/login` with no session; 404 while the flag `lanes-view` is off, with or without a session |
| GET | `/lanes/{product}` | a signed-in session | 200 with the line of the product, its requests with the title as a link to the source and the key, and the timeline of each request, with `No lines yet.` when it has none; 404 with the code `product-unknown` when the catalog does not hold the product; 302 to `/login` with no session; 404 while the flag `lanes-view` is off, with or without a session |

The product names come from the keys of the current weights, so a product whose weight is zero stays listed. The weights live in memory, so the names are gone after a restart until a weight is set again. The redirect leads to `/login`, which no route serves yet: the sign-in client waits for an answer from Identity. No request source is connected yet, so every line on `/lanes` is empty. No timeline source is connected yet either, so every request on `/lanes/{product}` shows `No lines yet.`.

## GitHub credential

The service reads the credential `lanes-github` at start-up. The chart injects it in one of two ways:

- `LANES_GITHUB`, an environment variable, when `lanes.github.credential-file` is unset.
- The file at `lanes.github.credential-file`, when that property is set. The file takes the place of the variable.

While the flag `lanes-claims` is off, the service answers from the fake GitHub port and reads no credential. The port is chosen on the first call made while the flag is on: the real GitHub adapter when the credential is present, otherwise a port that refuses every GitHub call with the code `credential-absent`. The refusal names the reference `lanes-github` and the variable, and holds no value. The choice holds until the service restarts. A missing credential also writes one log line with the same names. A configured file that cannot be read stops the start-up.

Every other route is denied until a later ticket permits it. The route `/probe/read` is a placeholder that the claims routes replace.

## Layout

- `src/main/kotlin/dev/kore/lanes/Application.kt` holds the application class.
- `src/main/resources/application.yaml` holds the configuration.
- `src/test/kotlin/dev/kore/lanes/` holds the tests.

Nothing deploys this service yet, so the route changes no running behaviour.
