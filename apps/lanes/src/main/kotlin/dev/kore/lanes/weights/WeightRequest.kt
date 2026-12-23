package dev.kore.lanes.weights

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.redaction.refusal
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

data class SetWeightRequest(val weight: Long, val reason: String)

class WeightRefused(val error: ErrorBody) : RuntimeException(error.message)

private val json = JsonMapper.builder().build()

fun parseSetWeight(body: String?): SetWeightRequest {
    if (body.isNullOrBlank()) {
        refuse(
            "bad-request",
            "The call has no body. Send a JSON object with the fields weight and reason.",
            "Send the request again with a JSON body that holds a whole weight and a reason.",
        )
    }
    val node = try {
        json.readTree(body)
    } catch (failure: JacksonException) {
        refuse(
            "bad-request",
            "The body is not valid JSON. Send a JSON object with the fields weight and reason.",
            "Send the request again with a JSON body that holds a whole weight and a reason.",
        )
    }
    if (!node.isObject) {
        refuse(
            "bad-request",
            "The body is not a JSON object. Send an object with the fields weight and reason.",
            "Send the request again with a JSON object that holds a whole weight and a reason.",
        )
    }
    val weight = node.get("weight")
    if (weight == null || !weight.isIntegralNumber || !weight.canConvertToLong() || weight.asLong() < 0) {
        refuse(
            "weight-invalid",
            "The weight is not a whole number of zero or more. Send the weight as a JSON integer such as 3.",
            "Send the request again with a whole number of zero or more as the weight, such as 0 or 3.",
        )
    }
    val reason = node.get("reason")
    if (reason == null || !reason.isString || reason.asString().isBlank()) {
        refuse(
            "bad-request",
            "The body has no reason. Send the field reason as a text that is not empty.",
            "Send the request again with a reason that says why the weight changes.",
        )
    }
    val text = reason.asString()
    if (text.length > MAX_REASON_CHARACTERS) {
        refuse(
            "reason-invalid",
            "The reason is longer than $MAX_REASON_CHARACTERS characters. Send a reason of 1 to $MAX_REASON_CHARACTERS characters.",
            "Send the request again with a shorter reason that says why the weight changes.",
        )
    }
    refusal(text)?.let { problem ->
        refuse(
            "reason-refused",
            "The reason holds text that Lanes refuses ($problem). Send a reason with no token or path.",
            "Send the request again with a reason that says why the weight changes, without a token or a path.",
        )
    }
    return SetWeightRequest(weight = weight.asLong(), reason = text)
}

private const val MAX_REASON_CHARACTERS = 200

private fun refuse(code: String, message: String, next: String): Nothing =
    throw WeightRefused(ErrorBody(code = code, message = message, next = next))
