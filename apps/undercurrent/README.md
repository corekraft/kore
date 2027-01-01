# undercurrent
A live shared board, built by the Kore factory and run on kore-vps as the platform's canary tenant

The layout test of the frontend, in `frontend/layout/`, runs in CI only.

## BFF

The BFF in `bff/` is a Kotlin Spring Boot service. It follows the Kotlin BFF template of corekraft/kore at `templates/kotlin-bff`, which holds the build file, the pinned versions and the sample tests. `scripts/check.sh` and `scripts/full.sh` run its tests with the Gradle wrapper when `bff/` exists.

The BFF lints its Kotlin with detekt 2.0.0-alpha.7 (plugin `dev.detekt`), which is pinned because detekt 1.x does not run on JDK 25. Move to a stable release when detekt publishes 2.0.0 or later with no pre-release suffix, and it supports JDK 25 and the Gradle and Kotlin versions of the BFF. Make that move in its own pull request.

The BFF keeps no access or refresh token after sign-in.

The BFF differs from the template in one place: its session tables are made by Flyway migrations in `migrations/`, and the app never migrates at start. To run the migrations against a local PostgreSQL, start one, set `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` and `PGSSLMODE`, run `./gradlew migrate` in `bff/`, then start the app.

## Sessions

While the flag `undercurrent.session-end` is on, a session ends eight hours after the person signed in at Keycloak, however active it is. It also ends after 30 minutes with no request. A removed or disabled user loses the session within eight hours ([A session of the board ends eight hours after the sign-in at Keycloak](../../docs/domains/undercurrent/decisions/0393-a-session-of-the-board-ends-eight-hours-after-the-sign-in-at-keycloak.md)).

### End the sessions of one person at once

Who may do this: an operator who can read the Secret `keycloak-admin` in the namespace `keycloak` and can restart a Deployment in the namespace of the app. Today that is the owner.

1. Open the Keycloak admin console of the environment, at the path `/admin/` of the Keycloak host, on the internal network. The public route refuses that path. Sign in with the account in the Secret `keycloak-admin`.
2. Select the realm `platform`, then `Users`, then the person.
3. Set `Enabled` to off. Keycloak then gives the person no new session.
4. On the tab `Sessions`, sign out every session of the person.
5. End the sessions of the app. They are in the memory of the BFF, so this step ends the session of every person, and each other person signs in again:

```sh
kubectl --context "$CTX" --namespace "$NS" rollout restart deployment undercurrent-bff
kubectl --context "$CTX" --namespace "$NS" rollout status deployment undercurrent-bff --timeout=5m
```

`CTX` and `NS` are the values in the [Undercurrent real app checks](../../docs/operations/undercurrent-real-app-checks.md#set-the-variables).

If the BFF runs with `GOLDEN_PATH_BFF_SHARED_SESSION` on, a restart ends no session. Delete the rows of that one person in place of the restart. The user id is on the page of the person in the console:

```sh
PRIMARY="$(kubectl --context "$CTX" --namespace "$NS" get pods --selector cnpg.io/cluster=undercurrent-db,cnpg.io/instanceRole=primary --output name)"
kubectl --context "$CTX" --namespace "$NS" exec "$PRIMARY" --container postgres -- psql --username postgres --dbname app --command "DELETE FROM spring_session WHERE principal_name = '<user id>';"
```

No step on this page has run on kore-nonprod or kore-prod.

<!-- pattern-check proof G, pull request 9905 -->

