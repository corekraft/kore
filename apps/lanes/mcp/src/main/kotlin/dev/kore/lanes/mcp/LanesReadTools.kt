package dev.kore.lanes.mcp

class ReadWeightsTool : LanesMcpTool {
    override val name: String = "read_weights"
    override val description: String = "Read the weight, share and real share of each product from Lanes (GET /weights)."
    override val method: String = "GET"
    override val path: String = "/weights"

    override fun routeFor(arguments: Map<String, String>): ApiRoute = ApiRoute(method, path)
}

class ReadQueueTool : LanesMcpTool {
    override val name: String = "read_queue"
    override val description: String =
        "Read the ordered queue of one product from Lanes (GET /queues/{product}). Takes product."
    override val method: String = "GET"
    override val path: String = "/queues/{product}"

    override fun routeFor(arguments: Map<String, String>): ApiRoute {
        val product = productArgument(arguments, name)
        return ApiRoute(method, "/queues/$product")
    }
}

private val PRODUCT_SLUG = Regex("[a-z0-9]+(-[a-z0-9]+)*")

internal fun productArgument(arguments: Map<String, String>, toolName: String): String {
    val product = arguments["product"]?.takeIf { it.isNotBlank() }
        ?: throw LanesMcpException(
            "No product given. Call `$toolName` with `product` set to the slug of the product, such as `alpha`.",
        )
    if (!PRODUCT_SLUG.matches(product)) {
        throw LanesMcpException(
            "The product `$product` is not a slug. Call `$toolName` with `product` set to a slug of lower-case letters, digits and hyphens, such as `alpha`.",
        )
    }
    return product
}

fun defaultTools(): List<LanesMcpTool> =
    listOf(
        ReadWeightsTool(),
        ReadQueueTool(),
        SetWeightTool(),
        OrderQueueTool(),
        NextClaimTool(),
        GiveBackClaimTool(),
    )
