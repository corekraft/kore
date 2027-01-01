package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

data class SnapshotPost(val json: JsonNode)

sealed interface AppendResult {
    object Appended : AppendResult

    data class Refused(val reason: String) : AppendResult

    data class Unavailable(val reason: String) : AppendResult
}

interface RecordAppender {
    fun append(post: SnapshotPost): AppendResult
}

sealed interface IngestResult {
    val httpStatus: Int

    object Appended : IngestResult {
        override val httpStatus: Int = 202
    }

    data class Invalid(val errors: List<String>) : IngestResult {
        override val httpStatus: Int = 422
    }

    data class Redacted(
        val pointers: List<String>,
        val fix: String? = null,
    ) : IngestResult {
        override val httpStatus: Int = 422
    }

    data class Refused(val reason: String) : IngestResult {
        override val httpStatus: Int = 422
    }

    data class Unavailable(val reason: String) : IngestResult {
        override val httpStatus: Int = 503
    }
}

internal const val LANE_RULES_FLAG = "undercurrent.cockpit-lane-rules"

class IngestRoute(
    private val appender: RecordAppender,
    private val textCheck: CockpitTextCheck = CockpitTextCheck({ emptySet() }),
    private val onNames: () -> Set<String> = { emptySet() },
) {
    fun post(
        json: JsonNode,
        runAddresses: Boolean = false,
        mandateValues: Boolean = false,
    ): IngestResult {
        val errors =
            SchemaCheck.check(
                json,
                runAddresses,
                placesOnly = textCheck.isOn(),
                mandateValues = mandateValues,
                laneRules = LANE_RULES_FLAG in onNames(),
            )
        if (errors.isNotEmpty()) return IngestResult.Invalid(errors)
        return textCheck.redactionOf("snapshot", json) ?: handOn(json)
    }

    private fun handOn(json: JsonNode): IngestResult =
        when (val result = appender.append(SnapshotPost(json))) {
            AppendResult.Appended -> IngestResult.Appended
            is AppendResult.Refused -> IngestResult.Refused(result.reason)
            is AppendResult.Unavailable -> IngestResult.Unavailable(result.reason)
        }
}
