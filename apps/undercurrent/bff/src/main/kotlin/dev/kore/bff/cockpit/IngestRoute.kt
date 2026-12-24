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

    data class Redacted(val pointers: List<String>) : IngestResult {
        override val httpStatus: Int = 422
    }

    data class Refused(val reason: String) : IngestResult {
        override val httpStatus: Int = 422
    }

    data class Unavailable(val reason: String) : IngestResult {
        override val httpStatus: Int = 503
    }
}

class IngestRoute(
    private val appender: RecordAppender,
    private val textCheck: CockpitTextCheck = CockpitTextCheck({ emptySet() }),
) {
    fun post(
        json: JsonNode,
        runAddresses: Boolean = false,
    ): IngestResult {
        val errors = SchemaCheck.check(json, runAddresses)
        val secrets = if (errors.isEmpty()) secretsOf(json) else emptyList()
        return when {
            errors.isNotEmpty() -> IngestResult.Invalid(errors)
            secrets.isNotEmpty() -> IngestResult.Redacted(secrets)
            else -> handOn(json)
        }
    }

    private fun secretsOf(json: JsonNode): List<String> =
        findSecrets(json).ifEmpty { textCheck.refusals("snapshot", json) }

    private fun handOn(json: JsonNode): IngestResult =
        when (val result = appender.append(SnapshotPost(json))) {
            AppendResult.Appended -> IngestResult.Appended
            is AppendResult.Refused -> IngestResult.Refused(result.reason)
            is AppendResult.Unavailable -> IngestResult.Unavailable(result.reason)
        }
}
