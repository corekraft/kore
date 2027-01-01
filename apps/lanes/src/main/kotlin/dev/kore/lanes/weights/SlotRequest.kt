package dev.kore.lanes.weights

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.redaction.refusal
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

data class SetSlotsRequest(val total: Long, val reason: String, val version: Long)

class SlotRefused(val error: ErrorBody) : RuntimeException(error.message)

private val json = JsonMapper.builder().build()

fun parseSetSlots(body: String?): SetSlotsRequest {
    if (body.isNullOrBlank()) {
        refuse(
            "bad-request",
            "The call has no body. Send a JSON object with the fields total, reason and version.",
            "Send the request again with a JSON body that holds a whole total, a reason and the version.",
        )
    }
    val node = try {
        json.readTree(body)
    } catch (failure: JacksonException) {
        refuse(
            "bad-request",
            "The body is not valid JSON. Send a JSON object with the fields total, reason and version.",
            "Send the request again with a JSON body that holds a whole total, a reason and the version.",
        )
    }
    if (!node.isObject) {
        refuse(
            "bad-request",
            "The body is not a JSON object. Send an object with the fields total, reason and version.",
            "Send the request again with a JSON object that holds a whole total, a reason and the version.",
        )
    }
    val total = node.get("total")
    if (total == null || !total.isIntegralNumber || !total.canConvertToLong() || total.asLong() < 0) {
        refuse(
            "bad-request",
            "The total is not a whole number of zero or more. Send the total as a JSON integer such as 4.",
            "Send the request again with a whole number of zero or more as the total, such as 0 or 4.",
        )
    }
    val reason = node.get("reason")
    if (reason == null || !reason.isString || reason.asString().isBlank()) {
        refuse(
            "bad-request",
            "The body has no reason. Send the field reason as a text that is not empty.",
            "Send the request again with a reason that says why the total changes.",
        )
    }
    val text = reason.asString()
    if (text.length > MAX_REASON_CHARACTERS) {
        refuse(
            "reason-invalid",
            "The reason is longer than $MAX_REASON_CHARACTERS characters. Send a reason of 1 to $MAX_REASON_CHARACTERS characters.",
            "Send the request again with a shorter reason that says why the total changes.",
        )
    }
    refusal(text)?.let { problem ->
        refuse(
            "reason-refused",
            "The reason holds text that Lanes refuses ($problem). Send a reason with no token or path.",
            "Send the request again with a reason that says why the total changes, without a token or a path.",
        )
    }
    val version = node.get("version")
    if (version == null || !version.isIntegralNumber || !version.canConvertToLong() || version.asLong() < 0) {
        refuse(
            "bad-request",
            "The version is missing or is not a whole number of zero or more. Send the field version as a JSON integer, the version that GET /slots shows.",
            "Read GET /slots, then send the request again with the version of the slots in the field version. If GET /slots shows version 0, send version 0.",
        )
    }
    return SetSlotsRequest(total = total.asLong(), reason = text, version = version.asLong())
}

private const val MAX_REASON_CHARACTERS = 200

private fun refuse(code: String, message: String, next: String): Nothing =
    throw SlotRefused(ErrorBody(code = code, message = message, next = next))
