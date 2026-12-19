---
status: accepted
summary: Kore attaches each service, agent and person to each platform product it needs through one kore-api attachment API, the member shapes each attachment only through what it requests, and a withdrawn attachment keeps its history.
date: 2026-12-18
last-verified: 2026-12-18
---

# ADR 0311: A service attaches to each platform product from its app record, and Kore makes each attachment

Source: [`infra/plans/24-undercurrent-cockpit.md` § Step 14](../../../../infra/plans/24-undercurrent-cockpit.md#step-14-owners-register-their-subjects)

## Context

A service needs more than a namespace and a database. It needs a card in Undercurrent, its flags in the flag service, and its telemetry in its dashboards. Today Kore renders some of this from the app record: the Crossplane composition, service observability, service probes, hostname ownership and image admission. The rest is manual. Undercurrent has no registration API yet. A person adds the flag service caller of an app to `roles.yaml` in the image of the flag service. Agents and people are members of the platform too, and they need some of the same products.

The owner settled this design in a grilling on 2026-12-18. The sibling Access design ([Access and Grants Plan](../../../../infra/plans/26-access-and-grants.md)) owns who may call whom. This ADR uses that design as an input.

## Decision

- **Attachment.** An attachment links one member in one environment to one platform product. Kore makes, changes and withdraws each attachment. The member takes no other step. Do not call this "registration", "enrolment", "binding" or "onboarding".
- **Members.** A member is a service, an agent or a person. Each product declares the member kinds that it accepts. For example, a service gets Undercurrent, telemetry and the flag service. An agent gets Undercurrent and telemetry.
- **Owner.** Attachment is a capability of the kore-api domain. Each product owns only its intake.
- **One API, three callers.** A service attaches when it tries to deploy to Kore. The Factory attaches an agent when it spawns the agent. Identity attaches a person when it makes their account. All three use the one attachment API of the Kore API.
- **Two intakes.** Each product chooses one:
  - Rendered: Kore renders the product configuration with the release. Service observability, service probes and the collector routes use this intake.
  - Pushed: Kore calls the product API with an idempotent request, keyed by member and environment. Undercurrent and the flag service use this intake.
- **The member owns the shape.** A member shapes each attachment only through what it requests. For example, `flags.yaml` is fully under the control of the app. Kore reads each app file from the signed release that it delivers, never from the repository head ([Each app version has one signed release for all environments and each environment adds only its values](0280-each-app-version-has-one-signed-release-for-all-environments-and-each-environment-adds-only-its-values.md)).
- **Access.** A service can expose a scope. A service that consumes the scope requests access for its workload identity. Kore carries out the request through the API. The Access design owns the shape of the request.
- **Answers.** An attachment request gets an answer immediately.
  - When a product refuses a request, Kore refuses the deploy attempt with the product's reason and the next step. The running version stays.
  - When a product is unreachable, the deploy continues and Kore retries the attachment.
  - Each product fails closed on its own side. For example, an app that is not attached reads its flags as off.
- **Withdrawal.** Kore withdraws an attachment when an environment or a service leaves the app record, when an agent ends, or when a person's account is disabled. The product keeps its history. Undercurrent shows a withdrawn member as grey.
- **Rotation.** Kore rotates each credential on the schedule of the secrets store. The old and the new credential overlap until the workload uses the new one. Kore revokes access when it withdraws the attachment.
- **Status.** `kore service status <name>` and the Kore API show one row for each product and environment: attached, pending, failed or withdrawn. Undercurrent links to this status.
- **Order.** Undercurrent comes first, then the flag service, then telemetry.

## Consequences

- An app adds only its app record and the files that it owns, such as `flags.yaml`. It never edits a product.
- The app rows of `roles.yaml` in the flag service go away. Attachment replaces them.
- Service observability, service probes and the collector routes keep their behaviour. They become attachments with status.
- A failure of a product never stops Kore or a running service. A refused request stops only the new deploy.
- The Kore API owns one more capability, and each product must offer an idempotent intake keyed by member and environment.
