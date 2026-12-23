package dev.kore.bff.registration

import dev.kore.bff.cockpit.AppendResult
import dev.kore.bff.cockpit.MAX_BYTES
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal const val REGISTRATION_DATABASE_DOWN =
    "The records database is down. Post again in a minute."

private const val STATUS_ACCEPTED = 202
private const val STATUS_BAD_REQUEST = 400
private const val STATUS_UNAUTHORIZED = 401
internal const val STATUS_NOT_FOUND = 404
private const val STATUS_PAYLOAD_TOO_LARGE = 413
private const val STATUS_UNPROCESSABLE = 422
internal const val STATUS_UNAVAILABLE = 503

private val MAPPER = JsonMapper.builder().build()

data class RegistrationAnswer(
    val status: Int,
    val json: String = "",
)

interface RegistrationAppender {
    fun append(report: JsonNode): AppendResult
}

class RegistrationRoute(
    private val credential: RegistrationCredentialCheck,
    private val appender: RegistrationAppender,
) {
    fun answer(
        flagOn: Boolean,
        authorization: String?,
        body: () -> ByteArray,
    ): RegistrationAnswer =
        when {
            !flagOn -> RegistrationAnswer(STATUS_NOT_FOUND)
            !credential.accepts(authorization) -> RegistrationAnswer(STATUS_UNAUTHORIZED)
            else -> report(body())
        }

    private fun report(bytes: ByteArray): RegistrationAnswer {
        if (bytes.size > MAX_BYTES) return RegistrationAnswer(STATUS_PAYLOAD_TOO_LARGE)
        return parse(bytes)?.let { record(it) } ?: RegistrationAnswer(STATUS_BAD_REQUEST)
    }

    private fun parse(bytes: ByteArray): JsonNode? = runCatching {
        MAPPER.readTree(bytes)
    }
        .getOrNull()
        ?.takeUnless { it.isMissingNode }

    private fun record(json: JsonNode): RegistrationAnswer {
        val refusals = RegistrationCheck.check(json)
        if (refusals.isNotEmpty()) return refused(refusals)
        return when (val result = appender.append(json)) {
            AppendResult.Appended -> {
                RegistrationAnswer(STATUS_ACCEPTED)
            }

            is AppendResult.Refused -> {
                refused(listOf(RegistrationRefusal("", "append-refused")))
            }

            is AppendResult.Unavailable -> {
                RegistrationAnswer(
                    STATUS_UNAVAILABLE,
                    MAPPER.writeValueAsString(mapOf("reason" to result.reason)),
                )
            }
        }
    }

    private fun refused(refusals: List<RegistrationRefusal>): RegistrationAnswer =
        RegistrationAnswer(
            STATUS_UNPROCESSABLE,
            MAPPER.writeValueAsString(
                mapOf(
                    "refusals" to refusals.map { mapOf("pointer" to it.pointer, "rule" to it.rule) }
                )
            ),
        )
}
