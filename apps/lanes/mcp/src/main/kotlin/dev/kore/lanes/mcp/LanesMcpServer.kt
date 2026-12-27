package dev.kore.lanes.mcp

class LanesMcpServer(val lanesMcpEnabled: Boolean = false) {
    private val registeredTools: List<String> = emptyList()

    fun toolList(): List<String> = if (lanesMcpEnabled) registeredTools else emptyList()
}
