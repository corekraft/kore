package dev.kore.lanes.sandboxask

class BaseUrlAbsentSandboxAskPort(private val property: String) : SandboxAskPort {
    override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult =
        SandboxAskResult.Refused(
            code = "agent-runtime-base-url-absent",
            message = "The agent-runtime base URL $property is absent, so Lanes refuses this sandbox ask. Set $property, then restart the service.",
        )
}
