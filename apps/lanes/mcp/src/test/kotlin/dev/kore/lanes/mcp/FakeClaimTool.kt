package dev.kore.lanes.mcp

class FakeClaimTool : LanesMcpTool {
    override val name: String = "claim_read"
    override val description: String = "Read one fake claim."
    override val method: String = "GET"
    override val path: String = "/claims/{id}"

    override fun routeFor(arguments: Map<String, String>): ApiRoute =
        ApiRoute("GET", "/claims/${arguments.getValue("id")}")
}
