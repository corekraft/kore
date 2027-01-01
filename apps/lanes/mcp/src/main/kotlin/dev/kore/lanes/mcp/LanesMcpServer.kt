package dev.kore.lanes.mcp

class LanesMcpServer internal constructor(
    val lanesMcpEnabled: Boolean = false,
    val lanesApiBase: String = "",
    private val tools: List<LanesMcpTool> = defaultTools(),
    private val api: LanesApi = HttpLanesApi(lanesApiBase),
    private val log: McpLog = McpLog.Stderr,
) {
    private val registeredTools: List<LanesMcpTool>
        get() = if (lanesMcpEnabled) tools else emptyList()

    fun toolList(): List<String> = registeredTools.map { it.name }

    fun callTool(name: String, arguments: Map<String, String>, session: McpSession): ApiAnswer {
        val tool = registeredTools.firstOrNull { it.name == name } ?: throw unknownTool(name)
        val answer = api.send(tool.routeFor(arguments), authorizationHeaders(session.token))
        log.write("lanes MCP tool `$name` answered ${answer.status}")
        return answer
    }

    private fun unknownTool(name: String): LanesMcpException =
        if (lanesMcpEnabled) {
            LanesMcpException("No tool named `$name` exists. Call `toolList()` to see the tools.")
        } else {
            LanesMcpException(
                "No tool named `$name` is registered, because the flag `$FLAG` is off. " +
                    "Ask lanes-lead about `$FLAG`; the flag stays off until its criteria in " +
                    "apps/lanes/flags.yaml hold.",
            )
        }

    companion object {
        const val FLAG = "lanes-mcp"

        fun fromFlags(
            flags: Map<String, Boolean>,
            lanesApiBase: String = "",
            tools: List<LanesMcpTool> = defaultTools(),
            api: LanesApi = HttpLanesApi(lanesApiBase),
            log: McpLog = McpLog.Stderr,
        ): LanesMcpServer = LanesMcpServer(
            lanesMcpEnabled = flags[FLAG] == true,
            lanesApiBase = lanesApiBase,
            tools = tools,
            api = api,
            log = log,
        )
    }
}

class McpSession(val token: String?)

interface LanesMcpTool {
    val name: String

    val description: String

    val method: String

    val path: String

    fun routeFor(arguments: Map<String, String>): ApiRoute
}

class LanesMcpException(message: String) : RuntimeException(message)

fun interface McpLog {
    fun write(line: String)

    companion object {
        val Stderr: McpLog = McpLog { System.err.println(it) }
    }
}
