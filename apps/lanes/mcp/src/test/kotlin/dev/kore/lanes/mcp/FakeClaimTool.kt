package dev.kore.lanes.mcp

class FakeClaimTool : LanesMcpTool {
    override val name: String = "claim_read"

    override fun routeFor(arguments: Map<String, String>): ApiRoute =
        ApiRoute("GET", "/claims/${arguments.getValue("id")}")
}
