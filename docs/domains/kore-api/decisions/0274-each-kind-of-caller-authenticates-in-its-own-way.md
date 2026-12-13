---
status: proposed
summary: A person signs in through Keycloak, a system uses an API token for one suborg kept in OpenBao, and a pipeline uses a GitHub OIDC token; the Kore API checks each token and makes no sign-in client of its own.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0274: Each kind of caller authenticates in its own way

Source: [`infra/plans/18-product-lanes.md` § Draft Product Map](../../../../infra/plans/18-product-lanes.md#draft-product-map)

The spec is [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190). This ADR is the work of [Write the ADR that sets the authentication for each kind of caller](https://github.com/corekraft/kore/issues/5219).

## Context

The Kore API has three kinds of caller: a person, a system such as the delivery loop, and a pipeline. Each kind proves who it is in its own way. The spec asks for one ADR that sets that way for each kind. [Write the ADR that gives the API a resource layer and a task layer](https://github.com/corekraft/kore/issues/5218) decides the layers that the callers use. This ADR does not decide them.

## Decision

- **A person** signs in through Keycloak. The products and teams of the person give the access. The portal calls the Kore API for the person. The Kore API checks the Keycloak token and reads the products and teams from it.
- **A system**, such as the delivery loop, uses an API token for one suborg. OpenBao keeps the token. The token reaches no suborg but its own.
- **A pipeline** uses a GitHub OIDC token. The Kore API checks the repository and the ref against the repositories that the suborg accepts. It refuses any other repository or ref.
- **The Kore API is a resource server.** It makes no sign-in client of its own.
- **Who creates a suborg.** Until [Undercurrent on corekraft.ca Plan](../../../../infra/plans/23-undercurrent-on-corekraft.md) makes Undercurrent public, a suborg comes from a Kore record, and the Kore API creates none. After that, a suborg admin of the parent creates a suborg through the API, in the quota of its parent. A person signs in as that admin. A suborg token and a pipeline token create no suborg, because each is for one suborg.

## Sign-in clients

[Each Service field names its owner and a negative test](../../suborgs/decisions/0262-each-service-field-names-its-owner-and-a-negative-test.md) sets the rule that no Service gets its own sign-in client. The rule applies to the Kore API. The Kore API is a Service in the platform suborg, and the rule has no exception for a platform app. This ADR does not break the rule. It makes no Keycloak client for a Service. The portal and the CLI keep the sign-in clients that they have or share, and the Kore API only checks their tokens.

A new sign-in client for the CLI or for the portal is a separate ticket and a separate decision. It is not a per-Service client.

The golden-path sign-in, which the flag `golden-path-signin` turns on in local, is not the basis of this ADR. [Golden-path app kit capabilities](../../golden-path/CAPABILITIES.md#golden-path-sign-in) describes it in its golden-path sign-in section. This ADR does not decide end-user authentication for tenant apps.

## Consequences

- The Kore API needs no sign-in client of its own. It checks three kinds of token.
- A suborg token reaches only its suborg. A pipeline token reaches only the repositories and refs that its suborg accepts.
- A new sign-in client for the CLI or for the portal needs its own ticket and its own decision.
- Who may create a suborg through the API waits until Undercurrent is public.
- End-user authentication for tenant apps stays open. This ADR does not decide it.
- This decision grants no permission. The consent gates of OpenBao and Keycloak still apply.
