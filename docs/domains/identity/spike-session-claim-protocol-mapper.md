---
status: active
summary: Keycloak 26.8.2 has no stable built-in mapper that sets a session name from a client credentials request. A custom protocol mapper can read the raw scope note instead. It needs a provider jar in the image, and in prod it refuses an invalid session name with an error that names the fix.
last-verified: 2026-12-19
---

# Spike: the custom protocol mapper for the session claim

## Questions

1. Which Keycloak SPI interface do you implement for a protocol mapper that sets a claim on an access token? Name the interface and the factory.
2. How does the mapper read the session name in a client credentials request? Does Keycloak give the request parameters to a mapper? If not, name a stable path that carries the value.
3. How does a mapper refuse to issue a token with an error that tells the fix? Name the exception or the call.
4. How do you build and pin a provider jar? Name the Keycloak build option and the Gradle setup. Name where the jar goes in the image.
5. Which tests can run without a live Keycloak?

This report is the spike for [docs(identity): the spike report on the custom protocol mapper for the session claim](https://github.com/corekraft/kore/issues/7589). It is the first slice of [feat(identity): the custom protocol mapper that puts the session name in the token of an agent](https://github.com/corekraft/kore/issues/7432). It follows [Spike: token exchange and the session claim in the identity provider](spike-token-exchange-and-session-claim.md). The plan is [Access and Grants](../../../infra/plans/26-access-and-grants.md), tracked by [spec(identity): Access and Grants, Steps 1 to 6 of the Access and Grants Plan](https://github.com/corekraft/kore/issues/6896).

## Sources

The source links point to tag 26.8.2 of Keycloak. I read each file at that tag.

- [OIDC access token mapper interface at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/OIDCAccessTokenMapper.java): the method that sets an access token claim.
- [Protocol mapper contract at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/server-spi-private/src/main/java/org/keycloak/protocol/ProtocolMapper.java): the mapper is also its factory.
- [Abstract OIDC protocol mapper at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/AbstractOIDCProtocolMapper.java): the transform method and the factory method.
- [Protocol mapper registration at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/resources/META-INF/services/org.keycloak.protocol.ProtocolMapper): the list of mapper classes that Keycloak loads.
- [Parameterized scope mapper at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/ParameterizedScopeMapper.java): a mapper that reads a feature gate and a request value.
- [Client credentials grant at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/grants/ClientCredentialsGrantType.java): the scope check and the client notes that the grant sets.
- [Token manager at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/TokenManager.java): the mapper call, the scope validation, and the copy of client notes.
- [Feature registry at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/common/src/main/java/org/keycloak/common/Profile.java): the status of `parameterized-scopes`.
- [Error response exception at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/services/ErrorResponseException.java): the exception that returns an OAuth error.
- [Rollback web application exception at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/services/RollbackWebApplicationException.java): the rollback that the error exception triggers.
- [Mapper unit test at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/test/java/org/keycloak/protocol/docker/mapper/AllowAllDockerProtocolMapperTest.java): a mapper test that starts no server.
- [Keycloak test framework annotation at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/test-framework/core/src/main/java/org/keycloak/testframework/annotations/KeycloakIntegrationTest.java): the annotation that enables the test framework.
- [Providers directory README at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/quarkus/dist/src/main/content/providers/README.md): where provider jars go and the build command.
- [Keycloak image Dockerfile at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/quarkus/container/Dockerfile): the image layout that holds `/opt/keycloak`.
- [Operator custom image Dockerfile at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/operator/scripts/Dockerfile-custom-image): the build step that runs `kc.sh build`.
- Keycloak 26.8.2 artifacts on Maven Central: [keycloak-core](https://repo1.maven.org/maven2/org/keycloak/keycloak-core/26.8.2/keycloak-core-26.8.2.pom), [keycloak-server-spi](https://repo1.maven.org/maven2/org/keycloak/keycloak-server-spi/26.8.2/keycloak-server-spi-26.8.2.pom), [keycloak-server-spi-private](https://repo1.maven.org/maven2/org/keycloak/keycloak-server-spi-private/26.8.2/keycloak-server-spi-private-26.8.2.pom) and [keycloak-services](https://repo1.maven.org/maven2/org/keycloak/keycloak-services/26.8.2/keycloak-services-26.8.2.pom). Each POM exists at 26.8.2.
- Kore's Keycloak operator chart: [crd-keycloaks.yaml](../../../infra/charts/keycloak-operator/templates/crd-keycloaks.yaml), which defines the field `spec.image`. The common values that set the server image by digest are in [keycloak-operator.yaml](../../../infra/environments/common/values/keycloak-operator.yaml).

The 26.8.2 source tree has no Gradle build for a provider. The Gradle setup in question 4 is a proposal. It is not from a source.

## Findings for question 1

The SPI interface is `OIDCAccessTokenMapper`, in the package `org.keycloak.protocol.oidc.mappers`. It has one method, `transformAccessToken`. The method takes the access token, the mapper model, the session, the user session and the `ClientSessionContext`. It returns the token.

The token manager calls this method for each mapper that implements the interface. It does this when it builds a client access token (source: token manager).

The mapper class extends `AbstractOIDCProtocolMapper` and implements `OIDCAccessTokenMapper`. The base class's `transformAccessToken` first checks the "add to access token" setting. It then calls `setClaim`, which the subclass overrides to write the claim.

The factory is the same class. `ProtocolMapper` extends `ProviderFactory<ProtocolMapper>`. The base class's `create(KeycloakSession)` is `final` and throws "UNSUPPORTED METHOD". So Keycloak does not build a second object from a factory. I read this in the source. I did not run Keycloak to confirm how the registry hands out the object.

Keycloak finds the class through a line in `META-INF/services/org.keycloak.protocol.ProtocolMapper`. The parameterized scope mapper shows the pattern. It sets `getId`, `getDisplayType`, `getDisplayCategory`, `getHelpText` and `getConfigProperties`. It implements `isSupported` to gate itself on a feature.

Answer: `OIDCAccessTokenMapper` is the interface. `AbstractOIDCProtocolMapper` is the base class, and the mapper class is also the factory. Register the class in the protocol mapper services file.

## Findings for question 2

Keycloak does not give the request parameters to a mapper. The mapper receives the token, the mapper model, the session, the user session and the client session context. None of these holds the form parameters. The client policy event `ServiceAccountTokenRequestContext` carries the form parameters, but only to client policies.

The grant stores the scope in a client note. `ClientCredentialsGrantType` calls `authSession.setClientNote(OIDCLoginProtocol.SCOPE_PARAM, scope)`. The constant `SCOPE_PARAM` is `scope`. `TokenManager` copies every client note of the authentication session onto the client session. A mapper can therefore read `clientSessionCtx.getClientSession().getNote("scope")`. This path is stable, and it needs no preview feature.

The grant checks the scope with `TokenManager.isValidScope`. With `parameterized-scopes` off, the check resolves each name against the client's scopes.

I read the code as ignoring a name that matches no client scope. Default client scopes are always added to the list. So a request with a default scope and an unknown `<scope name>:<session name>` item passes the check, and the note keeps the whole string. Without a default scope, the check finds no client scope and returns `invalid_scope`. The live tests below check both cases.

The other example is a client scope with a parameter. The parameterized scope mapper, `oidc-parameterized-scope-mapper`, reads the value after `<scope name>:`. It needs the `parameterized-scopes:v1` feature. The feature registry marks it as a preview feature. This report does not use it, because the preview decision is open (see the consequences).

Answer: the stable path is the `scope` client note. A custom mapper reads it and parses `<scope name>:<session name>`. The scope name and the claim name are still open.

## Findings for question 3

Throw `ErrorResponseException` from the package `org.keycloak.services`, with three arguments: the error, the description and the HTTP status. The class extends `RollbackWebApplicationException`. Its `createErrorResponse` returns a JSON body with the error and the description.

The rollback class marks the transaction rollback-only when Keycloak returns its response. So the writes of the request are undone. The grant creates the user session before it builds the token. A refusal therefore also drops that session. The live test checks this.

Use `OAuthErrorException.INVALID_SCOPE` as the error code. The grant already uses it for a bad scope (source: client credentials grant). Write the description so that it names the fix. For example: "The session name is not valid. Set the scope to the scope name, a colon, and a session name in the format that the owner sets." The format is an open decision, so this text is a placeholder.

Answer: `throw new ErrorResponseException(OAuthErrorException.INVALID_SCOPE, description, Response.Status.BAD_REQUEST)`.

The ticket sets the prod rule. The mapper refuses to issue the token when the caller gives a session name and the name is not valid. A request with no session name gets a token with no session claim.

## Findings for question 4

The build option is `kc.sh build`. The Keycloak image runs it to augment the server with its providers. The operator's custom image file shows the pattern. It starts `FROM` the Keycloak image, then runs `kc.sh build` with its options, such as `--features`.

The jar goes in `/opt/keycloak/providers/`. The providers README says to add the jar to the `providers` directory and then run `kc.sh build`. The image copies `/opt/keycloak` into place (source: the image Dockerfile).

The Keycloak resource defines the field `spec.image`, which names the custom image. Kore's common values set the operator's Keycloak server image by value, pinned by digest, in [keycloak-operator.yaml](../../../infra/environments/common/values/keycloak-operator.yaml). So the team builds the custom image once, then pins it by digest the same way.

Gradle setup, a proposal: a Java project with `compileOnly` dependencies on `keycloak-core`, `keycloak-server-spi`, `keycloak-server-spi-private` and `keycloak-services`, each at 26.8.2. Build one jar. Lock the versions with Gradle dependency locking, so the build is repeatable. Pin the jar version and the image digest together. The 26.8.2 tree has no Gradle file to cite, so this is not verified.

Answer: `kc.sh build`, with the jar in `/opt/keycloak/providers/`. The Gradle setup is a proposal.

## Findings for question 5

These tests need no live Keycloak:

- Unit tests of the mapper class. Keycloak tests its own mapper this way: `AllowAllDockerProtocolMapperTest` builds the mapper, sets a note on a test client session, and calls the transform. No server runs. The same pattern tests the session mapper, with mock sessions and a note named `scope`.
- Unit tests of the name check. The check is a pure function of the string.
- Unit tests of the factory. They check the id and the config properties.
- The image build with `kc.sh build`. It needs Docker and no cluster. It shows that the jar loads.

Keycloak's own integration tests use `@KeycloakIntegrationTest`. It starts a server for the test run. That is an integration test, not a unit test, and it is not a live platform Keycloak.

Answer: the mapper class, the name check and the factory can be unit tested with mocks. The image build checks the jar without a cluster.

## Consequences for the later steps

- Owner decision needed: may the platform's Keycloak run a custom provider jar? This report assumes yes. If not, the only built-in route is the `parameterized-scopes:v1` preview feature, and the sibling spike already names the preview question.
- Owner decision needed: does a non-prod environment also refuse an invalid session name? The ticket sets only the prod rule.
- Owner decision needed: the scope name, the claim name and the session-name format.
- Keep Keycloak at 26.8.2 in `infra/catalog/versions.yaml`. If the pin moves, read the sources again before a later step relies on this report.

## What stays unproven, and the live test that proves it

- The `scope` note carries the raw value of a client credentials request into the client session. Live test: request a token with a default scope and `scope=<scope name>:<session name>`. Decode the access token and check the claim.
- With a default scope present, an unknown `<scope name>:<session name>` item gets no error. Live test: send the request and check that it succeeds and that the token has the claim only when the mapper accepts the value.
- A scope list with only the session item fails with `invalid_scope`. Live test: request a token with that scope alone. Check the status and the error.
- A refused request writes no user session. Live test: count the user sessions of the agent client before and after a refused request.
- The refusal body names the fix. Live test: send an invalid session name. Check that `error_description` tells the caller what to change.
- The jar loads in the image. Live test: build the image with `kc.sh build`, start it on a test realm and check that Keycloak lists the mapper type.
- The claim reaches only the agent client. Live test: request tokens for the agent client and for a second client. Check that only the agent client's token has the claim.
- The Gradle build is repeatable. Live test: build the jar from a clean checkout with the locked versions. Check that the jar matches the pinned image.
