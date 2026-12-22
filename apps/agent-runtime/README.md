# Agent runtime service

The service `agent-runtime` is a Spring Boot Kotlin service. It will start and stop the throwaway agent sandboxes in which agent sessions run. With the flag on, `POST /api/v1/agent-sandboxes` starts an agent sandbox that the caller holds, in the suborg of the caller, with an `Idempotency-Key`. [openapi/agent-runtime.openapi.json](openapi/agent-runtime.openapi.json) is the contract. No environment runs the service. With the flag on, the service starts with stand-ins. Do not turn the flag on in an environment yet. No caller check is set, so the API refuses each caller with `CALLER_UNKNOWN`. No archive adapter is set, so no agent sandbox ends. No secrets adapter is set, so no credential leaves the service. The admission of Lanes is a stand-in in memory.

The flag `agent-runtime.sandbox-api` is off. It is declared in `flags.yaml`, and `application.yaml` sets the property `agent-runtime.api.enabled` to `false`. The API controller reads the property with `@ConditionalOnProperty`, so the API stays dark until a live run on kore-nonprod turns the flag on.

The decision [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../docs/decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md) sets the design.
