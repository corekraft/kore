package dev.kore.lanes.sandboxask

class AbsentAgentRuntimeCallerSource : AgentRuntimeCallerSource {
    override fun caller(): AgentRuntimeCaller? = null
}
