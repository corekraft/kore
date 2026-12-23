package dev.kore.bff.registration

import dev.kore.bff.cockpit.AppendResult
import dev.kore.bff.cockpit.MAX_BYTES
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal const val REGISTRATION_DATABASE_DOWN =
    "The records database is down. Post again in a minute."

private val MAPPER = JsonMapper.builder().build()

data class RegistrationAnswer(val status: Int, val json: String = "")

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
            !flagOn -> RegistrationAnswer(404)
            !credential.accepts(authorization) -> RegistrationAnswer(401)
            else -> report(body())
        }

    private fun report(bytes: ByteArray): RegistrationAnswer {
        if (bytes.size > MAX_BYTES) return RegistrationAnswer(413)
        val json =
            runCatching { MAPPER.readTree(bytes) }.getOrNull()
                ?.takeUnless { it.isMissingNode }
                ?: return RegistrationAnswer(400)
        val refusals = RegistrationCheck.check(json)
        if (refusals.isNotEmpty()) return refused(refusals)
        return when (val result = appender.append(json)) {
            AppendResult.Appended -> RegistrationAnswer(202)
            is AppendResult.Refused -> refused(listOf(RegistrationRefusal("", "append-refused")))
            is AppendResult.Unavailable ->
                RegistrationAnswer(503, MAPPER.writeValueAsString(mapOf("reason" to result.reason)))
        }
    }

    private fun refused(refusals: List<RegistrationRefusal>): RegistrationAnswer =
        RegistrationAnswer(
            422,
            MAPPER.writeValueAsString(
                mapOf(
                    "refusals" to
                        refusals.map { mapOf("pointer" to it.pointer, "rule" to it.rule) }
                )
            ),
        )
}
