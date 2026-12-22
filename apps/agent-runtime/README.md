# Agent runtime service

The service `agent-runtime` is a Spring Boot Kotlin service. It will start and stop the throwaway agent sandboxes in which agent sessions run. With the flag on, `POST /api/v1/agent-sandboxes` starts an agent sandbox that the caller holds, in the suborg of the caller, with an `Idempotency-Key`. [openapi/agent-runtime.openapi.json](openapi/agent-runtime.openapi.json) is the contract. `./gradlew jibDockerBuild` builds its image, which [images.json](images.json) declares. No workflow publishes the image. No environment runs the service. Do not turn the flag on yet: no bean supplies `SandboxService` or `CallerResolver`, so the application does not start with the flag on.

The flag `agent-runtime.sandbox-api` is off. It is declared in `flags.yaml`, and `application.yaml` sets the property `agent-runtime.api.enabled` to `false`. The API controller reads the property with `@ConditionalOnProperty`, so the API stays dark until a live run on kore-nonprod turns the flag on.

The decision [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../docs/decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md) sets the design.
