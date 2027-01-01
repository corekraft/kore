package dev.kore.lanes.mcp

import java.security.MessageDigest

class SetWeightTool : LanesMcpTool {
    override val name: String = "set_weight"
    override val description: String =
        "Set the weight of one product in Lanes (PUT /weights/{product}). Takes product, weight, reason and version."
    override val method: String = "PUT"
    override val path: String = "/weights/{product}"

    override fun routeFor(arguments: Map<String, String>): ApiRoute {
        val product = productArgument(arguments, name)
        val weight = wholeNumberArgument(arguments, "weight", name)
        val reason = reasonArgument(arguments, name)
        val version = wholeNumberArgument(arguments, "version", name)
        return ApiRoute(
            method = method,
            path = "/weights/$product",
            headers = mapOf(
                "Content-Type" to "application/json",
                "Idempotency-Key" to idempotencyKey(name, product, weight.toString(), reason, version.toString()),
            ),
            body = """{"weight":$weight,"reason":${jsonString(reason)},"version":$version}""",
        )
    }
}

class OrderQueueTool : LanesMcpTool {
    override val name: String = "order_queue"
    override val description: String =
        "Order the queue of one product in Lanes (PUT /queues/{product}). Takes product, leaves as issue numbers such as 7,9, reason and version."
    override val method: String = "PUT"
    override val path: String = "/queues/{product}"

    override fun routeFor(arguments: Map<String, String>): ApiRoute {
        val product = productArgument(arguments, name)
        val leaves = leavesArgument(arguments, name)
        val reason = reasonArgument(arguments, name)
        val version = wholeNumberArgument(arguments, "version", name)
        return ApiRoute(
            method = method,
            path = "/queues/$product",
            headers = mapOf(
                "Content-Type" to "application/json",
                "Idempotency-Key" to idempotencyKey(name, product, leaves.joinToString(","), reason, version.toString()),
            ),
            body = """{"leaves":[${leaves.joinToString(",")}],"reason":${jsonString(reason)},"version":$version}""",
        )
    }
}

private fun wholeNumberArgument(arguments: Map<String, String>, field: String, toolName: String): Long {
    val raw = arguments[field]?.trim()
    if (raw.isNullOrEmpty()) {
        throw LanesMcpException("No $field given. Call `$toolName` with `$field` set to a whole number of zero or more, such as 0 or 3.")
    }
    val value = raw.toLongOrNull() ?: throw LanesMcpException(
        "The field `$field` is not a whole number. Call `$toolName` with `$field` set to a whole number of zero or more, such as 0 or 3.",
    )
    if (value < 0) {
        throw LanesMcpException(
            "The field `$field` is below zero. Call `$toolName` with `$field` set to a whole number of zero or more, such as 0 or 3.",
        )
    }
    return value
}

private fun reasonArgument(arguments: Map<String, String>, toolName: String): String {
    val reason = arguments["reason"]
    if (reason.isNullOrBlank()) {
        throw LanesMcpException("No reason given. Call `$toolName` with `reason` set to a text that says why the change is made.")
    }
    return reason
}

private fun leavesArgument(arguments: Map<String, String>, toolName: String): List<Int> {
    val raw = arguments["leaves"]?.trim()
    if (raw.isNullOrEmpty()) {
        throw LanesMcpException("No leaves given. Call `$toolName` with `leaves` set to the issue numbers in order, such as `7,9`.")
    }
    val inner = raw.removePrefix("[").removeSuffix("]").trim()
    if (inner.isEmpty()) {
        if (raw == "[]") return emptyList()
        throw LanesMcpException("No leaves given. Call `$toolName` with `leaves` set to the issue numbers in order, such as `7,9`.")
    }
    return inner.split(",").map { part ->
        val value = part.trim().toIntOrNull() ?: throw LanesMcpException(
            "The field `leaves` holds a value that is not a whole issue number. Call `$toolName` with `leaves` set to issue numbers in order, such as `7,9`.",
        )
        if (value < 1) {
            throw LanesMcpException(
                "The field `leaves` holds $value, which is below 1. Call `$toolName` with `leaves` set to issue numbers of 1 or more in order, such as `7,9`.",
            )
        }
        value
    }
}

internal fun idempotencyKey(toolName: String, vararg parts: String): String {
    val canonical = (listOf(toolName) + parts).joinToString("|") { "${it.length}:$it" }
    val hash = MessageDigest.getInstance("SHA-256").digest(canonical.toByteArray(Charsets.UTF_8))
    return hash.joinToString("") { "%02x".format(it) }
}

internal fun jsonString(text: String): String = buildString {
    append('"')
    for (ch in text) {
        when (ch) {
            '"' -> append("\\\"")
            '\\' -> append("\\\\")
            '\n' -> append("\\n")
            '\r' -> append("\\r")
            '\t' -> append("\\t")
            else -> if (ch.code < 0x20) append("\\u%04x".format(ch.code)) else append(ch)
        }
    }
    append('"')
}
