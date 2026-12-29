---
status: accepted
summary: Grants reads the caller of each call from its bearer token. A token with a kore_suborg claim is a workload, and a token of a person client is a person. The check runs on the nine grant and policy routes, behind the flag grants.caller-check.enabled, which is off.
date: 2026-12-29
last-verified: 2026-12-29
---

# ADR 0466: Grants names the caller of each route from its token

Source: [Grants names the caller of each route](https://github.com/corekraft/kore/issues/9232)

## Context

The ticket asks that Grants name the caller of each route from the token of the call.

## Decision

The check and its chart make nine choices.

1. Grants reads the token from the header `Authorization: Bearer <token>`. It checks the signature against the key set of the realm platform, the issuer, the audience `grants` and the expiry.
2. A token that holds the claim `kore_suborg` is a workload. Its caller is the client named in the claim `azp`, and its suborg is the value of `kore_suborg`.
3. A token without `kore_suborg` is a person when its `azp` names a client on the list `grants.caller-tokens.person-clients`. Its caller is its subject. Grants refuses a token of a person client that holds `kore_suborg`.
4. The check covers the nine grant and policy routes. It does not cover the worker identity routes, which keep their own check.
5. The check is on only while `grants.caller-check.enabled` is true. While it is off, no route answers from the check.
6. Settings come from values, and every setting is off or empty by default. The switch `callerCheck.enabled` sets the environment variable GRANTS_CALLERCHECK_ENABLED to true or false. The issuer and the key set address of the tokens, `callerTokens.issuer` and `callerTokens.jwkSetUri`, set GRANTS_CALLERTOKENS_ISSUER and GRANTS_CALLERTOKENS_JWKSETURI. The person clients, `callerTokens.personClients`, set GRANTS_CALLERTOKENS_PERSONCLIENTS as one comma-separated value.
7. The issuer and the key set address come as a pair. The chart refuses one without the other, and the message names both values.
8. The approver clients go in SPRING_APPLICATION_JSON. The chart builds one JSON value. It holds the list of approver clients of each provider under `grants.providers.<provider>.approvers.clients`, from the values key `providers`. The JSON keeps each provider name as written. A name in an environment variable would lose its dashes, so a provider name could not be bound back exactly.
9. The approver persons come from an optional ConfigMap. The values name the ConfigMap in `approverPersonsConfigMap`. The chart mounts it read only at `/etc/grants/approvers`, and it names that folder in SPRING_CONFIG_ADDITIONAL_LOCATION with the `optional:` prefix. The ConfigMap holds an `application.yaml` file with the approver persons of each provider. The list is not in git, so the values never hold it. The optional prefix and the optional volume let the pod start before the ConfigMap exists.

Grants reads the ConfigMap only at its start. So a new or changed list needs a restart of the pod. While the ConfigMap is missing, there is no approver person.

The check names each caller. It refuses a call with no valid token.

The check is the first stage of access by attributes. A policy on attributes will replace the rules that name callers one by one.

Which namespaces may call is a separate change, [The Grants chart admits calls from listed namespaces only](https://github.com/corekraft/kore/issues/9709).

With the check on, the create, decision, revocation and policy routes act for their caller under these rules.

1. Grants makes a grant request for the caller of its token. A person cannot make a request. Grants refuses a body that names another caller.
2. An approver of the provider of the request makes a decision on a grant request. The requester never decides its own request. The subject or the client of the token is the `decidedBy` of the decision. Grants refuses a different `decidedBy` in the body.
3. An approver of the provider of the grant, or the requester of the grant, makes a revocation.
4. An approver of its provider reads a policy. Only a person approver of its provider sets a policy, for a named service and for `*`.
5. Grants answers 404 to a decision or a revocation by a caller who is neither an approver nor the requester. The answer is the same as for an unknown id. Grants writes an audit line that names the caller, the id and the cause, `not approver, not requester`.

Each approver list is at `grants.providers.<provider>.approvers`, with two lists. The list `persons` holds the subjects of persons. The list `clients` holds the client ids of workloads.

No chart sets these lists yet, so no provider has an approver. The chart change of [Grants names the caller of each route](https://github.com/corekraft/kore/issues/9232) adds them. It records where each list comes from, who changes it and where a change shows.

A provider name is one for all suborgs. The keys of `grants.providers` are the only list of providers, so each name appears there once. Grants does not need a load check.

These lists are the first stage of access by attributes. A policy on attributes replaces them.

Each decision, revocation and policy change that succeeds writes one audit line that names the caller.

## Reasons

Choice 4. The worker identity routes already name their caller from its token, with refusals of their own. The ticket covers the nine grant and policy routes, so this change leaves the worker identity routes with their own check.

Choice 2 and choice 3. A realm token names its client and, for a workload, its suborg. Grants reads both from the token, so it needs no list of callers to name the caller of a call.

Choice 5. The routes change their answers only when the owner turns the check on. So a deployment that has not set the flag keeps its routes as they are.

The create rule. The request names the caller of its token, so no caller can ask in the name of another.

The decision rule. An approver of the provider answers for the decision, and the requester must not approve its own request.

The revocation rule. An approver of the provider answers for the grant. The requester may also end the grant it asked for.

The policy rule. A policy change can remove the review, so only a person sets a policy.

Grants refuses to start when `grants.worker-identity.enabled` or `grants.expiry.enabled` is true while `grants.caller-check.enabled` is false. Each of those two flags turns on a path that changes grant records for the callers of Grants. The two paths are the worker identity routes and the expiry job that expires due requests. A path that changes a record needs the caller known from its token. So Grants refuses to start rather than run it with the check off. The refusal names the flag to set.

The start conditions and the token settings of [A worker identity is a Grants record that ends with its sandbox](./0333-a-worker-identity-is-a-grants-record-that-ends-with-its-sandbox.md) change with this record. That record gave the worker identity its own token settings, `grants.worker-identity.caller-tokens`, which no longer exist. The worker identity routes keep their own check. They share with the other routes only the token decoder and the settings, `grants.caller-tokens`. The worker identity flag starts only with the check on, for the same reason. Reason: one set of token settings means that a wrong setting shows at start, not at the first call.

## Consequences

- The token settings are `grants.caller-tokens.issuer`, `grants.caller-tokens.jwk-set-uri` and `grants.caller-tokens.person-clients`. They replaced `grants.worker-identity.caller-tokens`, which no longer exists.
- Grants refuses to start when `grants.worker-identity.enabled` or `grants.expiry.enabled` is true and `grants.caller-check.enabled` is false. It also refuses to start with the check on and an empty issuer or key set address. Grants refuses to start when one of `grants.caller-check.enabled`, `grants.worker-identity.enabled` or `grants.expiry.enabled` has a value other than `true` or `false`. Letter case does not matter. Grants also refuses a value with a space or an empty value. Each such refusal names that property and its two values.
- When Grants cannot read the key set, a call answers 503 with the fix to send it again. Grants logs the cause.
- A call with no token, or a token that the key set does not sign, answers 401 with the header or the rule that failed.
