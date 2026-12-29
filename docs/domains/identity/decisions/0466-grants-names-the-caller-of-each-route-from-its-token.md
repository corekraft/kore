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

The check makes five choices.

1. Grants reads the token from the header `Authorization: Bearer <token>`. It checks the signature against the key set of the realm platform, the issuer, the audience `grants` and the expiry.
2. A token that holds the claim `kore_suborg` is a workload. Its caller is the client named in the claim `azp`, and its suborg is the value of `kore_suborg`.
3. A token without `kore_suborg` is a person when its `azp` names a client on the list `grants.caller-tokens.person-clients`. Its caller is its subject. A token of a person client that holds `kore_suborg` is refused.
4. The check covers the nine grant and policy routes. It does not cover the worker identity routes, which keep their own check.
5. The check is on only while `grants.caller-check.enabled` is true. While it is off, no route answers from the check.

The check names each caller. It refuses a call with no valid token.

The check is the first stage of access by attributes. A policy on attributes will replace the rules that name callers one by one.

With the check on, the create, decision, revocation and policy routes act for their caller under these rules.

1. A grant request is made for the caller of its token. A person cannot make a request. A body that names another caller is refused.
2. A decision on a grant request is made by an approver of the provider of the request. The requester never decides its own request. The `decidedBy` of the decision is the subject or the client of the token. A different `decidedBy` in the body is refused.
3. A revocation is made by an approver of the provider of the grant, or by the requester of the grant.
4. A policy is read by an approver of its provider. A policy is set by a person approver of its provider only, for a named service and for `*`.
5. A decision or a revocation by a caller that is neither an approver of the provider nor the requester of the request answers 404, as for an unknown id. Its audit line names the caller, the id and the cause, `not approver, not requester`.
6. A grant request is read by an approver of its provider or by its requester, on `GET /api/v1/grant-requests/{id}`. Each other caller gets 404 with the same body as for an unknown id, and no ETag.
7. The list of grant requests, `GET /api/v1/grant-requests?provider=`, and the list of grants, `GET /api/v1/grants?provider=`, return every item to an approver of the provider. Each other caller gets only the items of its own caller. The query value `caller` on the list of grants only narrows the list, so it cannot widen it to another caller's items.
8. A grant request is removed only by its requester, on `DELETE /api/v1/grant-requests/{id}`. An approver of the provider that is not the requester gets 403, with the cause `not requester`. Each other caller gets 204, the answer for an unknown id, with the cause `not approver, not requester`, and nothing changes. That answer comes before the version check, so no version shows that an id exists.

A refused read or remove writes one audit line. It names the caller, the id and the cause, and each value in the line is written with its control characters escaped, so the line stays one line. A refused decision or revocation writes the same kind of line.

Each approver list is at `grants.providers.<provider>.approvers`, with two lists. The list `persons` holds the subjects of persons. The list `clients` holds the client ids of workloads.

No chart sets these lists yet, so no provider has an approver. The chart change of [Grants names the caller of each route](https://github.com/corekraft/kore/issues/9232) adds them. It records where each list comes from, who changes it and where a change shows.

A provider name is one for all suborgs. The keys of `grants.providers` are the only list of providers, so each name appears there once, and no load check is needed.

These lists are the first stage of access by attributes. A policy on attributes replaces them.

Each decision, revocation and policy change that succeeds writes one audit line that names the caller.

## Reasons

Choice 4. The worker identity routes already name their caller from its token, with refusals of their own. The ticket covers the nine grant and policy routes, so this change leaves the worker identity routes with their own check.

Choice 2 and choice 3. A realm token names its client and, for a workload, its suborg. Grants reads both from the token, so it needs no list of callers to name the caller of a call.

Choice 5. The routes change their answers only when the owner turns the check on, so a deployment that has not set the flag keeps its routes as they are.

The create rule. The request names the caller of its token, so no caller can ask in the name of another.

The decision rule. An approver of the provider answers for the decision, and the requester must not approve its own request.

The revocation rule. An approver of the provider answers for the grant. The requester may also end the grant it asked for.

The policy rule. A policy change can remove the review, so only a person sets a policy.

Grants refuses to start when `grants.worker-identity.enabled` or `grants.expiry.enabled` is true while `grants.caller-check.enabled` is false. Each of those two flags turns on a path that changes grant records for the callers of Grants: the worker identity routes, and the expiry job that expires due requests. A path that changes a record needs the caller known from its token, so Grants refuses to start rather than run it with the check off. The refusal names the flag to set.

The start conditions and the token settings of [A worker identity is a Grants record that ends with its sandbox](./0333-a-worker-identity-is-a-grants-record-that-ends-with-its-sandbox.md) change with this record. That record gave the worker identity its own token settings, `grants.worker-identity.caller-tokens`, which no longer exist. The worker identity routes keep their own check. They share with the other routes only the token decoder and the settings, `grants.caller-tokens`. The worker identity flag starts only with the check on, for the same reason. Reason: one set of token settings means that a wrong setting shows at start, not at the first call.

## Consequences

- The token settings are `grants.caller-tokens.issuer`, `grants.caller-tokens.jwk-set-uri` and `grants.caller-tokens.person-clients`. They replaced `grants.worker-identity.caller-tokens`, which no longer exists.
- Grants refuses to start when `grants.worker-identity.enabled` or `grants.expiry.enabled` is true and `grants.caller-check.enabled` is false. It also refuses to start with the check on and an empty issuer or key set address. It refuses to start when `grants.caller-check.enabled`, `grants.worker-identity.enabled` or `grants.expiry.enabled` has a value other than `true` or `false`, ignoring letter case; a value with a space or an empty value refuses too. Each such refusal names that property and its two values.
- When Grants cannot read the key set, a call answers 503 with the fix to send it again. The cause is logged.
- A call with no token, or a token that the key set does not sign, answers 401 with the header or the rule that failed.
