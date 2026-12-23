---
status: active
summary: Each component states its access as a reach and a caller. Every call needs an identity and a grant that the provider decides. A new Identity product, Grants, keeps the decisions behind one API. Agents get their own identity. Six steps, each built dark and rolled out through the flag service on proof.
last-verified: 2026-12-18
---

# Access and Grants Plan

## Purpose

An app states who can reach each of its components and how each caller proves who it is. Kore does the rest: listeners, names, certificates, identity clients, token checks and scopes. The app writes no security code.

Internal services answer only on the tailnet. Public services answer on the internet and the tailnet. Callers are people, systems and agents. Agents are first-class callers with their own identity.

## The Owner Statements

The owner set the target in a grilling on 2026-12-18:

> internal services to be accessible via tailscale vpn (intranet) but not via internet. I think there should be a concept of gateway context for apps. [...] I also want something for the agents. because agents are a first class citizen of kore

> identity is always required.. but also grant is required so that we can secure a service to make sure that if something "accidentally" gets accessed i.e. sombody manually creates a pod that shouldn't really have access to the service, their calls won't succeed

> self-service usage is an ask for desired state. but the service being called dictates their own policy

> we build against open standards (principle) and we are vendor agnostic. abstractions should hide the hard parts so that we have better control

> built dark, use flagger, proof of rollout

## Words

The terms are in the [App model](../../docs/domains/app-model.md): access, reach, caller, scope, grant, grant request and approval policy. Grants is in the [Identity glossary](../../docs/domains/identity/GLOSSARY.md).

## Decisions

- [Each component states its access as a reach and a caller](../../docs/decisions/0307-each-component-states-its-access-as-a-reach-and-a-caller.md)
- [Grant decisions live in the Grants service and the record holds only the request and the policy](../../docs/domains/identity/decisions/0308-grant-decisions-live-in-the-grants-service-and-the-record-holds-only-the-request-and-the-policy.md)
- [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](../../docs/domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md)
- [Agents have their own identity for each role and act for a person only by token exchange](../../docs/domains/identity/decisions/0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md)

These decisions stay as they are:

- One realm for all callers, from [Run a Keycloak for the platform organization's operators](../../docs/domains/identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md). An organization that needs its own company sign-in gets it as a linked identity provider, not as a second realm.
- The BFF keeps the user session on the server, from [The golden-path BFF keeps its session and tokens on the server](../../docs/domains/golden-path/decisions/0241-the-golden-path-bff-keeps-its-session-and-tokens-on-the-server.md).
- The internal and external Gateways, from [vps has an internal Gateway on the tailnet and an external Gateway on public 443](../../docs/domains/name-serving/decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md).

## How The Decisions Settled

| Question                   | Answer                                                                                                                                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shape of the record field  | `access` on each component: one entry or a list, written `<reach>-<caller>`. No entry means `internal-user`.                                                                                                                           |
| Reach                      | `internal` (tailnet only) or `public` (internet and tailnet). Public includes internal.                                                                                                                                                |
| Caller                     | `user`, `system`, `agent` or `none`. `none` stands alone for its reach.                                                                                                                                                                |
| Same organization          | Identity and a grant are always necessary. Being in the same organization approves nothing.                                                                                                                                            |
| Grant request              | The caller states it in its own record. It is desired state, not access.                                                                                                                                                               |
| Approval policy            | The provider sets it on each service: approve, review or refuse. The organization can set a default that services inherit. With no policy, the default is review. The caller learns the outcome at once.                               |
| Where a decision lives     | In the Grants service, an Identity product, behind one API. The screen, agents and pull requests use that API. Undercurrent links to the screen.                                                                                       |
| Notices                    | The Undercurrent inbox and the provider's agent first, email after a delay. A request that nobody decides expires after 14 days.                                                                                                       |
| Revoke                     | The provider can revoke at any time. Tokens live 5 minutes. When the caller removes its request, the grant ends.                                                                                                                       |
| Where the token check runs | North-south at the ingress Gateways. East-west at the waypoint of each suborg. A component under heavy load can get its own waypoint. No sidecars.                                                                                     |
| Workload identity          | A SPIFFE ID names each workload and agent. In the cluster, the ServiceAccount token is exchanged for an access token. Outside the cluster, SPIRE issues the identity later. Until then, a client secret comes through the Secrets API. |
| Agents                     | One client for each agent role. The session name is a claim. Token exchange adds the person when the agent acts for a person.                                                                                                          |
| MCP                        | A component that accepts `agent` and publishes OpenAPI gets an MCP endpoint at the Gateway. A component that speaks MCP itself states it, and Kore routes it.                                                                          |
| `public-none`              | Allowed. The external Gateway applies a default rate limit for each address and a body size limit. The record can raise them.                                                                                                          |
| Standards                  | Records and APIs use only open-standard terms: OAuth 2.0 scopes and clients, JWT, Token Exchange, JWT client assertion, SPIFFE, OIDC, Gateway API, OpenAPI, MCP. Keycloak, agentgateway, Istio and SPIRE stay behind adapters.         |
| Realm                      | One realm.                                                                                                                                                                                                                             |

## Steps

Each step is built dark behind a flag and is turned on through the flag service on proof of rollout.

### Step 1: Access in the record

- [ ] `access` on each component replaces `gateway`: `internal` becomes `internal-user` and `external` becomes `public-user`.
- [ ] Reach and the callers `user` and `none` work. `public-none` gets the default limits.
- [ ] The Undercurrent record states `public-user`. Today it states `internal`, but Undercurrent serves on its public name.

### Step 2: Token checks with hand-written grants

- [ ] `system` and `agent` callers: the ingress Gateway and the waypoint check the issuer, the audience, the expiry and the scope.
- [ ] A component states its `scopes`. Grants are written by hand in the record until Step 3.
- [ ] In the cluster, a workload exchanges its ServiceAccount token for an access token. A spike confirms that the identity provider supports this as a stable feature.
- [ ] A pod that no record declares gets no token.

### Step 3: The Grants service

- [ ] Grants, an Identity product, keeps grant requests, grants and approval policies behind one API.
- [ ] Its own access: `internal-user`, `internal-agent` and `internal-system`. Its own grants are built into the platform.
- [ ] Notices go to the Undercurrent inbox and the provider's agent, then by email. Requests expire after 14 days. Revoke works.
- [ ] The approval screen is linked from Undercurrent.

### Step 4: Agent identity

- [ ] One client for each agent role. The session name is a claim.
- [ ] Token exchange adds the person when an agent acts for a person.

### Step 5: MCP

- [ ] A component that accepts `agent` and publishes OpenAPI gets an MCP endpoint. Each tool needs the scope of its operation.
- [ ] Native MCP components are routed.

### Step 6: SPIRE for callers outside the cluster

- [ ] SPIRE issues identities to callers outside the cluster, such as kore-agents and the other cluster. **Deferred.** Owner-main decided no SPIRE server now, in [Decision: Where does the SPIRE server run? What is the name and owner of its discovery endpoint? Who owns each outside caller that holds a Keycloak client secret?](https://github.com/corekraft/kore/issues/7903). [No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner](https://github.com/corekraft/kore/blob/main/docs/domains/identity/decisions/0352-no-spire-server-now-and-one-temporary-client-secret-for-a-caller-on-kore-agent-runner.md) records it. On 2026-12-23, a caller on kore-agent-runner met the reopen trigger, and owner-main accepted one temporary client secret for it, in kore-nonprod only. The next review is before the second lane moves to a sandbox.
- [ ] Owner-main retires the client secrets of those callers. **Deferred.** Owner-main can rotate and delete the temporary client secret. Its request shows how. The one client and its secret reach owner-main as their own request, with scope, place, undo and proof. See [Decision: Where does the SPIRE server run? What is the name and owner of its discovery endpoint? Who owns each outside caller that holds a Keycloak client secret?](https://github.com/corekraft/kore/issues/7903) and [No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner](https://github.com/corekraft/kore/blob/main/docs/domains/identity/decisions/0352-no-spire-server-now-and-one-temporary-client-secret-for-a-caller-on-kore-agent-runner.md).

## What Stays Open

- App registration: Kore registers each delivered service with the products it needs, such as Undercurrent, the flag service and the telemetry collector. A separate grilling decides it, and its plan uses Access as an input.
