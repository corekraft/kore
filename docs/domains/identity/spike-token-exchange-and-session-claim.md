---
status: active
summary: Keycloak 26.8.2 supports token exchange from a person's token as a stable feature, enabled by default, but a session name reaches an agent's token only through a preview feature or custom code.
last-verified: 2026-12-19
---

# Spike: token exchange and the session claim in the identity provider

## Questions

1. Does Keycloak 26.8.2 support token exchange as a stable feature? The exchange turns one token into a token for a person, in the same realm. Name the feature switch and the gate that allows the exchange. Name the claims that the new token holds (`sub` and `act`).
2. How does the name of a session reach a token of an agent that has a client-secret client? Check a client mapper from a request parameter, and any other mechanism. Say which one fits. Say what each one needs.

This spike is Step 4 of the [Access and Grants Plan](../../../infra/plans/26-access-and-grants.md). The issue [spec(identity): Access and Grants, Steps 1 to 6 of the Access and Grants Plan](https://github.com/corekraft/kore/issues/6896) tracks the plan.

## Sources

The source links point to tag 26.8.2 of Keycloak.

- [Feature registry at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/common/src/main/java/org/keycloak/common/Profile.java): the status of each feature, and the rule that enables it by default.
- [Standard token exchange provider at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/tokenexchange/StandardTokenExchangeProvider.java): the checks on the requester, the subject token and the audience, and the refused parameters.
- [Standard token exchange provider factory at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/tokenexchange/StandardTokenExchangeProviderFactory.java): the feature that enables the provider.
- [Legacy token exchange provider factory at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/tokenexchange/V1TokenExchangeProviderFactory.java): the feature that enables the legacy provider.
- [Token exchange grant at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/grants/TokenExchangeGrantType.java): the order in which the providers and the client policies see a request.
- [Token exchange delegation provider at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/tokenexchange/TokenExchangeDelegationProvider.java): how the provider writes the `act` claim.
- [Client attribute names at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/server-spi-private/src/main/java/org/keycloak/protocol/oidc/OIDCConfigAttributes.java) and [client configuration wrapper at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/OIDCAdvancedConfigWrapper.java): the switch for standard token exchange on a client.
- [Token manager at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/TokenManager.java): the `sub`, `azp` and `act` claims.
- [Impersonation session note at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/server-spi-private/src/main/java/org/keycloak/models/ImpersonationSessionNote.java): the note that carries the impersonator.
- [Client credentials grant at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/grants/ClientCredentialsGrantType.java): the session and the notes of a client credentials token.
- Mappers, at tag 26.8.2: [user session note](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/UserSessionNoteMapper.java), [hardcoded claim](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/HardcodedClaim.java), [claims parameter](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/ClaimsParameterTokenMapper.java), [script](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/ScriptBasedOIDCProtocolMapper.java) and [parameterized scope](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/ParameterizedScopeMapper.java).
- Parameterized scopes, at tag 26.8.2: [authorization context from scopes](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/services/util/AuthorizationContextUtil.java), [client session context](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/services/util/DefaultClientSessionContext.java), [client scope model](https://github.com/keycloak/keycloak/blob/26.8.2/server-spi/src/main/java/org/keycloak/models/ClientScopeModel.java), [scope type provider](https://github.com/keycloak/keycloak/blob/26.8.2/server-spi-private/src/main/java/org/keycloak/protocol/oidc/scope/ParameterizedScopeTypeProvider.java) and [scope parser](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/rar/parsers/ClientScopeAuthorizationRequestParser.java).
- [Authorization details processor manager at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/rar/AuthorizationDetailsProcessorManager.java): the handling of the `authorization_details` parameter.
- Upstream tests, at tag 26.8.2: [parameterized scope mapper test](https://github.com/keycloak/keycloak/blob/26.8.2/tests/base/src/test/java/org/keycloak/tests/oauth/ParameterizedScopeMapperTest.java) and [parameterized scope grant test](https://github.com/keycloak/keycloak/blob/26.8.2/tests/base/src/test/java/org/keycloak/tests/oauth/ParameterizedScopesOAuthGrantTest.java).
- [Enabling and disabling features](https://www.keycloak.org/server/features): the lists of supported, preview and deprecated features.
- [Token exchange, latest published](https://www.keycloak.org/securing-apps/token-exchange): the status of each token exchange feature, the switch on each client, and the delegation claims.

## Findings for question 1

Feature status:

- `token-exchange-standard:v2` is standard token exchange. Its registry name is `TOKEN_EXCHANGE_STANDARD_V2`, and its type is `DEFAULT`. The features page lists it as a supported feature. Keycloak enables it by default.
- `token-exchange:v1` is legacy token exchange. Its type is `PREVIEW`, and the registry marks it deprecated. The docs say it is not enabled by default.
- `token-exchange-delegation:v1` is a preview feature. It depends on `parameterized-scopes:v1`, which is also a preview feature, and on `token-exchange-standard:v2`.

Gate on each client:

- The client attribute `standard.token.exchange.enabled` must be `true`. Its default is `false`. The docs call this the "Standard token exchange" switch. They say to turn it on for the requester client.
- The requester must be a confidential client. The provider refuses a public client. The docs say the same.
- Keycloak refuses a request that names a target client with the enabled setting turned off.
- Keycloak refuses a requester that is not in the audience of the subject token. A requester that issued the subject token is exempt.

Client policy:

- No client policy grants the exchange. The client attribute decides first. A client policy sees the `TOKEN_EXCHANGE_REQUEST` event only after a provider accepts the request. An executor on that event can refuse the request. It cannot grant one.

Refused by standard token exchange:

- The parameters `requested_subject` (impersonation), `requested_issuer` and `subject_issuer`.
- A subject token that has an `act` or `may_act` claim.
- A subject token that is not an access token.

Claims of the new token:

- `sub` holds the ID of the person who owns the subject token.
- `azp` is the ID of the requester client.
- `act` is not set by the exchange. The token manager sets `act` only when the user session carries the impersonator note, which Keycloak sets when an administrator impersonates a user. Delegation sets `act` from an actor token, but delegation is a preview feature.

Answer: stable

Token exchange from a person's token is a stable feature. Its feature switch is `token-exchange-standard:v2`, enabled by default. A client may use it only when its `standard.token.exchange.enabled` attribute is `true`. The new token holds `sub` for the person and `azp` for the requester. It holds no `act`.

## Findings for question 2

Built-in mappers and paths:

- User session note mapper (`oidc-usersessionmodel-note-mapper`): copies a user session note into a claim. A client credentials request creates a new service-account user session on each token request. The grant sets only Keycloak's own notes: the client ID, the client host and the client address. No value from the caller reaches a note.
- Hardcoded claim (`oidc-hardcoded-claim-mapper`): writes one fixed value per mapper. A value per session would need one client per session.
- Claims parameter mapper (`oidc-claims-param-token-mapper`): reads the `claims` value that an authorization request stores on the client session. A client credentials request stores no such value.
- Script mapper (`oidc-script-based-mapper`): needs the `scripts:v1` preview feature. Its bindings are `user`, `realm`, `token`, `userSession` and `keycloakSession`. None of them is a request parameter.
- `authorization_details` parameter: the client credentials grant copies the value into a client note. The processor manager refuses a `type` that no processor handles. A processor is a Java provider, so Kore needs a custom build. The value reaches the token response as an `authorization_details` field. The source I read sets no claim from it.
- Parameterized scope mapper (`oidc-parameterized-scope-mapper`): copies the value that follows `<scope name>:` in the `scope` request parameter into a claim. It needs the `parameterized-scopes:v1` preview feature.

Answer: no stable built-in path. The parameterized scope mapper fits the need. Of the paths in this report, it is the only built-in path that carries a value from a client credentials request into a claim. It needs no custom Java, but it needs a preview feature.

What the parameterized scope mapper needs:

- The `parameterized-scopes:v1` feature. It is a preview feature, and the docs say preview features are not recommended for production.
- A client scope with the attribute `is.parameterized.scope` set to `true`.
- A type for the client scope. The type `string` accepts any value. The type `custom` checks the value against the regular expression in `parameterized.scope.regexp`. A regular expression can enforce the format of a session name.
- The mapper `oidc-parameterized-scope-mapper` on that client scope. The mapper names the claim.
- The client scope assigned to the agent client as an optional scope. The scope parser reads only optional scopes.
- A request with `scope=<scope name>:<session name>`. The value is every character after the first colon that follows the scope name. The value cannot contain a space, because the scope string splits on spaces. The value cannot be longer than 255 characters.

Two limits of the source:

- The authorization context comes from the `scope` string. I found no grant type check in that path, so the source should reach a client credentials token. The two upstream tests I read cover the authorization code flow, CIBA and introspection. I found no client credentials case in them.
- An invalid value does not fail the request. The parser logs a warning and drops the scope. The request succeeds, and the token has no session claim. An audit can then miss the session.

## What stays unproven, and the live test that proves it

Question 1:

- The exchanged token has `sub` for the person, `azp` for the requester and no `act`. Live test: exchange a real person's access token with a confidential client whose switch is on. Decode the new token and check the three claims.
- Keycloak refuses the exchange when the switch is off. Live test: send the same request with the switch off. Record the error that Keycloak returns.
- Keycloak refuses the exchange for a public client, and for a subject token that has an `act` claim. Live test: send each request and record the refusal.
- The feature is on in the Keycloak that the platform runs. The feature is on by default, but the `features` section of the Keycloak resource can disable it. Live test: read the features that the running server reports as enabled.

Question 2:

- A session name reaches the access token of a client credentials request through `scope`. Live test: on a test realm with `parameterized-scopes:v1` enabled, request a client credentials token with `scope=<scope name>:<session name>`. Decode the access token and check the claim.
- An invalid session name leaves out the claim without an error. Live test: send a value that fails the regular expression, and a value over 255 characters. Check that the request succeeds, that the claim is absent, and that the server logs the warning.
- Turning on the preview feature changes no other token. Live test: compare the tokens of the test realm before and after you turn on the feature.

## Consequence for the later steps

- Use standard token exchange. Keep `token-exchange-standard:v2` on. Do not turn on the legacy `token-exchange:v1` feature.
- The person is in `sub`, and the agent client is in `azp`. Do not depend on `act` to name the agent.
- Keep Keycloak at 26.8.2 in `infra/catalog/versions.yaml`. If the pin moves, read the feature registry of the new version again before a later step relies on this answer.
- The session name needs the `parameterized-scopes:v1` preview feature. The docs say it is not recommended for production. Owner decision needed: whether the platform's Keycloak may run a preview feature. If not, Kore must build a custom protocol mapper in a provider, and the platform then owns that code.
- Give the session-name scope a `custom` type with a regular expression. A value that fails the check is then dropped without an error, so the live test above must watch for a missing claim.

## Decision of the owner

- Standard token exchange goes ahead. Each requester client gets the attribute `standard.token.exchange.enabled` through the chart, behind a flag that is off by default. The render goes to the owner before nonprod.
- The platform runs the preview feature `parameterized-scopes:v1` in nonprod only, behind a flag that is off in prod. It never turns on in prod while it is a preview feature.
- The prod route is a custom protocol mapper. Prod activation needs that mapper proven in nonprod, or the feature marked stable in a Keycloak release that Kore pins.
