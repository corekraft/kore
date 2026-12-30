package dev.kore.lanes.queues

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.redaction.refusal
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

data class OrderQueueRequest(
    val leaves: List<Int>,
    val reason: String,
    val version: Long,
)

class QueueRefused(val error: ErrorBody) : RuntimeException(error.message)

const val IDEMPOTENCY_KEY_HEADER = "Idempotency-Key"

private const val MAX_KEY_CHARACTERS = 64
private const val MAX_REASON_CHARACTERS = 200

private val json = JsonMapper.builder().build()

fun parseQueueIdempotencyKey(header: String?): String {
    if (header.isNullOrEmpty()) {
        refuse(
            "bad-request",
            "The call has no Idempotency-Key header. Send the header Idempotency-Key with a new key of 1 to 64 characters for each new order.",
            "Send the request again with an Idempotency-Key header of 1 to 64 characters, and the same key on each retry of the same order.",
        )
    }
    if (header.length > MAX_KEY_CHARACTERS) {
        refuse(
            "bad-request",
            "The Idempotency-Key is longer than $MAX_KEY_CHARACTERS characters. Send a key of 1 to $MAX_KEY_CHARACTERS characters.",
            "Send the request again with a shorter Idempotency-Key of 1 to $MAX_KEY_CHARACTERS characters.",
        )
    }
    return header
}

fun parseOrderQueue(body: String?): OrderQueueRequest {
    if (body.isNullOrBlank()) {
        refuse(
            "bad-request",
            "The call has no body. Send a JSON object with the fields leaves, reason and version.",
            "Send the request again with a JSON body that holds the ordered leaves, a reason and the version.",
        )
    }
    val node = try {
        json.readTree(body)
    } catch (failure: JacksonException) {
        refuse(
            "bad-request",
            "The body is not valid JSON. Send a JSON object with the fields leaves, reason and version.",
            "Send the request again with a JSON body that holds the ordered leaves, a reason and the version.",
        )
    }
    if (!node.isObject) {
        refuse(
            "bad-request",
            "The body is not a JSON object. Send an object with the fields leaves, reason and version.",
            "Send the request again with a JSON object that holds the ordered leaves, a reason and the version.",
        )
    }
    val leavesNode = node.get("leaves")
    if (leavesNode == null || !leavesNode.isArray) {
        refuse(
            "bad-request",
            "The body has no list of leaves. Send the field leaves as a JSON array of whole issue numbers of one or more.",
            "Send the request again with leaves as an array such as [12,11].",
        )
    }
    val leaves = mutableListOf<Int>()
    for (leafNode in leavesNode.values()) {
        if (!leafNode.isIntegralNumber || !leafNode.canConvertToInt() || leafNode.asInt() < 1) {
            refuse(
                "bad-request",
                "A leaf in the list is not a whole issue number of one or more. Send each leaf as a JSON integer such as 12.",
                "Send the request again with leaves as whole issue numbers of one or more.",
            )
        }
        leaves.add(leafNode.asInt())
    }
    val reasonNode = node.get("reason")
    if (reasonNode == null || !reasonNode.isString || reasonNode.asString().isBlank()) {
        refuse(
            "bad-request",
            "The body has no reason. Send the field reason as a text that is not empty.",
            "Send the request again with a reason that says why the queue is ordered this way.",
        )
    }
    val reasonText = reasonNode.asString()
    if (reasonText.length > MAX_REASON_CHARACTERS) {
        refuse(
            "bad-request",
            "The reason is longer than $MAX_REASON_CHARACTERS characters. Send a reason of 1 to $MAX_REASON_CHARACTERS characters.",
            "Send the request again with a shorter reason that says why the queue is ordered this way.",
        )
    }
    refusal(reasonText)?.let { problem ->
        refuse(
            "bad-request",
            "The reason holds text that Lanes refuses ($problem). Send a reason with no token or path.",
            "Send the request again with a reason that says why the queue is ordered this way, without a token or a path.",
        )
    }
    val versionNode = node.get("version")
    if (versionNode == null || !versionNode.isIntegralNumber || !versionNode.canConvertToLong() || versionNode.asLong() < 0) {
        refuse(
            "bad-request",
            "The version is missing or is not a whole number of zero or more. Send the field version as a JSON integer, the version of the queue that this order starts from.",
            "Read GET /queues/{product}, then send the order again with the current version in the field version. A product with no stored order starts at version 0.",
        )
    }
    return OrderQueueRequest(
        leaves = leaves,
        reason = reasonText,
        version = versionNode.asLong(),
    )
}

private fun refuse(code: String, message: String, next: String): Nothing =
    throw QueueRefused(ErrorBody(code = code, message = message, next = next))
