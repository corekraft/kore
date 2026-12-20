package dev.kore.lanes.weights

import dev.kore.lanes.api.ErrorBody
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
    return SetWeightRequest(weight = weight.asLong(), reason = reason.asString())
}

private fun refuse(code: String, message: String, next: String): Nothing =
    throw WeightRefused(ErrorBody(code = code, message = message, next = next))
