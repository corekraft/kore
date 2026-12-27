package dev.kore.flagger.evaluation

import dev.kore.flagger.api.ApiException
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode

const val MAX_PERCENTAGE = 100
const val MIN_PERCENTAGE = 1

fun percentageOf(body: JsonNode, field: String, maximum: Int): Int {
    val value = body.path(field).takeIf { it.isIntegralNumber }?.asLong()
    if (value == null || value < MIN_PERCENTAGE || value > maximum) {
        throw ApiException(
            HttpStatus.BAD_REQUEST, "FIELD_INVALID",
            "The field \"$field\" must be a whole number from $MIN_PERCENTAGE to $maximum.",
        )
    }
    return value.toInt()
}
