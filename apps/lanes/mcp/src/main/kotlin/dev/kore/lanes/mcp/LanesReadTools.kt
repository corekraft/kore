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
        if (!PRODUCT_SLUG.matches(product)) {
            throw LanesMcpException(
                "The product `$product` is not a slug. Call `read_queue` with `product` set to a slug of lower-case letters, digits and hyphens, such as `alpha`.",
            )
        }
        return ApiRoute("GET", "/queues/$product")
    }
}

private val PRODUCT_SLUG = Regex("[a-z0-9]+(-[a-z0-9]+)*")

fun defaultTools(): List<LanesMcpTool> = listOf(ReadWeightsTool(), ReadQueueTool())
