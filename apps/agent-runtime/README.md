# Agent runtime service

The service `agent-runtime` is a Spring Boot Kotlin service. It will start and stop the throwaway agent sandboxes in which agent sessions run. This first slice holds only the application class and its configuration. No environment runs it.

The flag `agent-runtime.sandbox-api` is off. It is declared in `flags.yaml`, and `application.yaml` sets the property `agent-runtime.api.enabled` to `false`. Later tickets read the property with `@ConditionalOnProperty`, so the API stays dark until a live run on kore-nonprod turns the flag on.

The decision [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../docs/decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md) sets the design.
