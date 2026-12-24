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
