package dev.kore.lanes.sandboxask

data class AgentRuntimeCaller(val bearer: String, val callerId: String, val suborg: String)

interface AgentRuntimeCallerSource {
    fun caller(): AgentRuntimeCaller?
}
