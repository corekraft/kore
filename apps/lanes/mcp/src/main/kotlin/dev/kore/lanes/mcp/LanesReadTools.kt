package dev.kore.lanes.mcp

class ReadWeightsTool : LanesMcpTool {
    override val name: String = "read_weights"

    override fun routeFor(arguments: Map<String, String>): ApiRoute = ApiRoute("GET", "/weights")
}

class ReadQueueTool : LanesMcpTool {
    override val name: String = "read_queue"

    override fun routeFor(arguments: Map<String, String>): ApiRoute {
        val product = arguments["product"]?.takeIf { it.isNotBlank() }
            ?: throw LanesMcpException(
                "No product given. Call `read_queue` with `product` set to the slug of the product, such as `alpha`.",
            )
        return ApiRoute("GET", "/queues/$product")
    }
}

fun defaultTools(): List<LanesMcpTool> = listOf(ReadWeightsTool(), ReadQueueTool())
