package dev.kore.lanes.mcp

import org.assertj.core.api.Assertions.assertThat

class ParityRig(val server: LanesMcpServer, val api: LanesApi, val tools: List<LanesMcpTool>)

fun ParityRig.assertParity(toolName: String, arguments: Map<String, String>, token: String?) {
    val tool = checkNotNull(tools.firstOrNull { it.name == toolName }) {
        "No fake tool named `$toolName` is in the parity rig. Add it to the tools of the rig."
    }
    val viaTool = server.callTool(toolName, arguments, McpSession(token))
    val viaApi = api.send(tool.routeFor(arguments), authorizationHeaders(token))
    assertThat(viaTool)
        .describedAs("the tool `%s` answers differently from its API call", toolName)
        .isEqualTo(viaApi)
}
