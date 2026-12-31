package dev.kore.lanes.sandboxask

class FakeAgentRuntimeCallerSource(
    private val bearer: String,
    private val callerId: String,
    private val suborg: String,
) : AgentRuntimeCallerSource {
    override fun caller(): AgentRuntimeCaller = AgentRuntimeCaller(bearer, callerId, suborg)
}
