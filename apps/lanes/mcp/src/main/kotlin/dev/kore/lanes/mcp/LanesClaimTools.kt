package dev.kore.lanes.mcp

class NextClaimTool : LanesMcpTool {
    override val name: String = "next_claim"
    override val description: String =
        "Ask Lanes for the next claim of one product for one agent sandbox (POST /next-claim). Takes product, sandbox and an optional idempotencyKey."
    override val method: String = "POST"
    override val path: String = "/next-claim"

    override fun routeFor(arguments: Map<String, String>): ApiRoute {
        val product = productArgument(arguments, name)
        val sandbox = sandboxArgument(arguments, name)
        val suppliedKey = idempotencyKeyArgument(arguments, name)
        return ApiRoute(
            method = method,
            path = path,
            headers = mapOf(
                "Content-Type" to "application/json",
                "Idempotency-Key" to (suppliedKey ?: idempotencyKey(name, product, sandbox)),
            ),
            body = """{"product":${jsonString(product)},"sandbox":${jsonString(sandbox)}}""",
        )
    }
}

class GiveBackClaimTool : LanesMcpTool {
    override val name: String = "give_back_claim"
    override val description: String =
        "Give back an open claim in Lanes (POST /claims/{key}/give-back). Takes key and reason."
    override val method: String = "POST"
    override val path: String = "/claims/{key}/give-back"

    override fun routeFor(arguments: Map<String, String>): ApiRoute {
        val key = claimKeyArgument(arguments, name)
        val reason = giveBackReasonArgument(arguments, name)
        return ApiRoute(
            method = method,
            path = "/claims/$key/give-back",
            headers = mapOf("Content-Type" to "application/json"),
            body = """{"reason":${jsonString(reason)}}""",
        )
    }
}

private val CLAIM_KEY = Regex("c-[0-9]{1,10}")

private fun idempotencyKeyArgument(arguments: Map<String, String>, toolName: String): String? {
    val key = arguments["idempotencyKey"] ?: return null
    if (key.length !in 1..64 || key.any { it !in '!'..'~' }) {
        throw LanesMcpException(
            "The value of `idempotencyKey` is not 1 to 64 printable characters. " +
                "Call `$toolName` with `idempotencyKey` set to 1 to 64 printable ASCII characters with no spaces, such as `claim-retry-2`, " +
                "or leave it out to use the key that the tool makes.",
        )
    }
    return key
}

private fun sandboxArgument(arguments: Map<String, String>, toolName: String): String {
    val sandbox = arguments["sandbox"]
    if (sandbox.isNullOrBlank()) {
        throw LanesMcpException(
            "No sandbox given. Call `$toolName` with `sandbox` set to the id of the agent sandbox, such as `sbx-1`.",
        )
    }
    return sandbox
}

private fun claimKeyArgument(arguments: Map<String, String>, toolName: String): String {
    val key = arguments["key"]
    if (key.isNullOrBlank()) {
        throw LanesMcpException(
            "No key given. Call `$toolName` with `key` set to a claim key, such as `c-123`.",
        )
    }
    if (!CLAIM_KEY.matches(key)) {
        throw LanesMcpException(
            "The claim key `$key` is not a claim key. Call `$toolName` with `key` set to `c-` and 1 to 10 digits, such as `c-123`.",
        )
    }
    return key
}

private fun giveBackReasonArgument(arguments: Map<String, String>, toolName: String): String {
    val reason = arguments["reason"]
    if (reason.isNullOrBlank()) {
        throw LanesMcpException(
            "No reason given. Call `$toolName` with `reason` set to a text that says why the claim is given back.",
        )
    }
    return reason
}
