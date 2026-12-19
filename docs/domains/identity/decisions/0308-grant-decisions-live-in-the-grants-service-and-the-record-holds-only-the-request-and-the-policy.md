---
status: accepted
summary: A caller states a grant request in its own record and a provider states its approval policy in its own record, but each grant decision lives in the Grants service behind one API, not in git.
date: 2026-12-18
last-verified: 2026-12-18
---

# ADR 0308: Grant decisions live in the Grants service and the record holds only the request and the policy

Source: [`infra/plans/26-access-and-grants.md` § Decisions](../../../../infra/plans/26-access-and-grants.md#decisions)

## Context

A call from one service to another needs permission. The record holds a Grant today. The owner wants control on the provider: the provider decides whether a request is approved at once, reviewed or refused, and a reviewer can be a person on a screen, an agent or a pull request. [Each app requests its desired state from its own repository](../../../principles/platform/README.md) applies to the request, but a request is not access.

## Decision

- **Grant request.** A caller states it in its own record. It is desired state, not access.
- **Approval policy.** A provider states it for each service: approve, review or refuse. The organization can set a default that its services inherit. With no policy, the default is review.
- **Grant.** The decision is the provider's, made by a provider approver or by the provider's agent under its policy. The requester never approves its own request. Being in the same organization approves nothing.
- **Grants service.** A new Identity product, Grants, keeps grant requests, grants and approval policies behind one API. The screen, agents and pull requests all use that API. Undercurrent links to its screen. Its own access is `internal-user`, `internal-agent` and `internal-system`, and its own grants are built into the platform.
- **The caller learns the outcome at once:** granted, waiting for approval, or refused.
- **Notices** go to the Undercurrent inbox and the provider's agent first, then by email. A request that nobody decides expires after 14 days.
- **Revoke.** The provider can revoke a grant at any time. When the caller removes its request, the grant ends.

## Consequences

- Grant decisions are not in git. Git holds the request and the policy, and Grants holds the decisions and their history.
- Grants applies each decision to the identity provider through an adapter.
- An approval needs no pull request.
