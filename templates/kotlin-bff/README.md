# Kotlin BFF template

Golden-path template for a Kotlin Spring Boot backend for frontend
([ADR 0046](../../docs/domains/golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md)).

- Jib builds the image on the pinned GraalVM JDK, run as a JVM. The base is the
  Oracle Linux 9 variant of JDK 25.0.2, which starts on x86-64-v2 hosts
  ([ADR 0144](../../docs/domains/golden-path/decisions/0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md)).
- The OpenTelemetry Java agent is downloaded by version and checked against its
  pinned SHA-256 before it is used.
- `aotTraining` runs the app once in the same base image with the agent, stops
  after the Spring context refreshes, and writes the JDK AOT cache that Jib adds
  as a layer.

Build: `gradle jib --image=<ref>` (needs Docker for the training run). Nothing
deploys this template yet; the live build and startup measurement are owed.

## Sign-in

Sign-in is behind the `golden-path-signin` flag, off in every environment
overlay. The Service's chart passes the flag to the application as
`GOLDEN_PATH_SIGNIN`, and only the exact value `true` turns the flow on. A
value that is neither `true` nor `false` refuses to start.

With the flag off, every route answers as it did before sign-in existed, and no
session is created.

The flow adds one authenticated probe, `GET /api/whoami`, under `/api` so the
delivered route reaches it. With sign-in on, a signed-in session gets 200 and
`{"signedIn":true}`, with no token, claim, name or session id in it. Without a
session the request is redirected to `/oauth2/authorization/golden-path`, never
answered 200. With the flag off it answers 404.

With the flag on, set these three environment variables at run time. They are
never committed, and the client secret is never logged or printed:

- `OIDC_ISSUER_URI`: the OIDC provider's issuer. Discovery is read from it when
  the application starts.
- `OIDC_CLIENT_ID`: the client id the provider issued.
- `OIDC_CLIENT_SECRET`: the client secret the provider issued.

A missing or blank variable refuses to start, and the message names it. The
session cookie is host-only, HttpOnly, Secure and SameSite lax. Every path
except the health probes (`/actuator/health`) and the sign-in routes needs a
signed-in session; an unauthenticated request is redirected to sign-in and
never served.

## Flags

`GET /api/flags` answers the application's own flags, read from the flags file
the platform mounts at `/etc/kore/flags` (the `kore.flags.directory` setting).
The answer is a JSON object with one boolean per flag the file sets to a boolean.
A flag the file does not name, or sets to anything but a JSON boolean, is left
out, so a reader treats it as off. A missing or unreadable file answers `{}`.
The file is re-read at most every 30 seconds. With sign-in on, the route needs a
signed-in session like every other `/api` path.

## Session store

With sign-in on and `GOLDEN_PATH_BFF_SHARED_SESSION=true`, the session and the
OAuth2 authorization request live in a PostgreSQL database through Spring Session
JDBC
([ADR 0184](../../docs/domains/golden-path/decisions/0184-the-golden-path-bff-keeps-its-session-in-the-platform-postgresql-database.md)),
so a callback that lands on another replica finds them, and the signed-in BFF can
run more than one replica once the chart turns `golden-path-bff-shared-session` on.
The chart sets that variable only while the flag is on. Without it, sessions stay
in memory and the signed-in BFF runs one replica.
The Service's chart claims the database through the
platform PostgreSQL API and passes its connection by reference as
`SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME` and
`SPRING_DATASOURCE_PASSWORD`; set these at run time. They are never committed, the
password is never logged or printed, and with the store on a missing one refuses to
start and names it and the flag. `application.yaml` holds no connection value.

- With sign-in off there is no datasource, no JDBC session and no session cookie,
  so the AOT training and verify runs need no database.
- With sign-in on and the flag off, the context starts with no datasource and the
  sessions in memory.
- The tables are created at start by an idempotent script under a PostgreSQL
  advisory lock, so replicas that start together do not race.
- A session lasts 30 minutes from its last request, and each replica deletes
  expired rows every five minutes.
- The database is not part of `/actuator/health`: a database blip does not
  restart or unready the replicas.
- The session cookie is named `SESSION`; its attributes are unchanged.

The one-replica rule of issue 1837 stays in the chart until
`golden-path-bff-shared-session` is on. The signed-in scale-out and
high-availability claims wait for the live runs on issue 1841.

Pinned sign-in dependencies and their evidence are in
[`infra/catalog/compatibility.md`](../../infra/catalog/compatibility.md).

## Migrations

Flyway runs only in the `migrate` command, `dev.kore.bff.migration.MigrateKt`,
never at app start. The migration files live in `templates/migrations`, are
copied onto the classpath as `db/migration`, and are recorded in the
`schema_migrations` table. The command reads `PGHOST`, `PGPORT`, `PGDATABASE`,
`PGUSER`, `PGPASSWORD` and `PGSSLMODE`, the variables the platform Job sets. A
missing or blank variable stops it and names that variable. The password is
never printed.

To migrate a local PostgreSQL, set the five variables and `PGSSLMODE`, then run
`gradle migrate` in `templates/kotlin-bff`. Each migration file holds no `SET`
line: the command sets the lock and statement timeouts on each connection.

Until the later step of issue [Capability request: the Kotlin BFF template uses Flyway, squawk, Hikari settings, Kotest and Kotlin linters](https://github.com/corekraft/kore/issues/3765) that removes the app's table creation lands, the app still creates
the same two tables at start, under the session store above. A database that the
app has already started against has those tables but no `schema_migrations`
history, so `migrate` refuses it. To recover, stop the app, then drop the two
session tables and run the migrate command again (locally: `gradle migrate` in the
app's BFF folder) before the app starts again. The tables hold only sessions, so every signed-in user signs in
again. Drop the attributes table with the session table in one statement:
`DROP TABLE SPRING_SESSION_ATTRIBUTES, SPRING_SESSION;`.

## App flags

The workload chart mounts the service's flag state as the directory
`/etc/kore/flags`, holding `flags.json`, a JSON object of flag name to boolean
([App flags](../../docs/domains/app-flags/CHARTER.md)). The BFF reads it through
`FlagReader`, a Spring bean whose directory is `kore.flags.directory`. It re-reads
the file at most every 30 seconds, so a change reaches a flag in up to that
long. A missing file, a malformed file, a file that is not a JSON object, a flag
it does not name and a value that is not `true` all read as off. The reader
never writes the file.
