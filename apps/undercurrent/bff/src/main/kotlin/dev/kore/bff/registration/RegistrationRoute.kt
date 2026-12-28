package dev.kore.bff.registration

import dev.kore.bff.cockpit.AppendResult
import dev.kore.bff.cockpit.LaneSubjectCheck
import dev.kore.bff.cockpit.MAX_BYTES
import dev.kore.bff.cockpit.SANDBOX_KIND
import dev.kore.bff.cockpit.SandboxReportCheck
import java.time.Instant
import org.slf4j.LoggerFactory
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal const val REGISTRATION_DATABASE_DOWN = "The records database is down."
internal const val DATABASE_DOWN_FIX = "Post again in a minute."

private const val PRODUCT_RULE = "product-not-allowed"
private const val LANE_SUBJECT_LAYOUT = "lane subject layout"
private const val SANDBOX_LAYOUT = "sandbox report layout"
private const val APPEND_REFUSED_FIX =
    "Send the report again, with each field as the layout names it."
private const val STATUS_ACCEPTED = 202
private const val STATUS_BAD_REQUEST = 400
private const val STATUS_UNAUTHORIZED = 401
private const val STATUS_FORBIDDEN = 403
internal const val STATUS_NOT_FOUND = 404
private const val STATUS_PAYLOAD_TOO_LARGE = 413
private const val STATUS_UNPROCESSABLE = 422
internal const val STATUS_UNAVAILABLE = 503

private val MAPPER = JsonMapper.builder().build()
private val routeLog = LoggerFactory.getLogger("dev.kore.bff.registration.Route")

data class RegistrationAnswer(
    val status: Int,
    val json: String = "",
)

interface RegistrationAppender {
    fun append(report: JsonNode): AppendResult
}

internal fun unavailableAnswer(
    cause: String,
    fix: String,
): RegistrationAnswer = RegistrationAnswer(STATUS_UNAVAILABLE, answerJson(cause, fix))

internal fun answerJson(
    cause: String,
    fix: String,
    extra: Map<String, Any?> = emptyMap(),
): String = MAPPER.writeValueAsString(mapOf<String, Any?>("cause" to cause, "fix" to fix) + extra)

class RegistrationRoute(
    private val credential: RegistrationCredentialCheck,
    private val appender: RegistrationAppender,
    private val log: (String) -> Unit = { routeLog.info(it) },
    private val now: () -> Instant = { Instant.now() },
) {
    fun answer(
        flagOn: Boolean,
        authorization: String?,
        sandboxesOn: Boolean = false,
        body: () -> ByteArray,
    ): RegistrationAnswer {
        val sender = if (flagOn) credential.senderOf(authorization) else null
        return when {
            !flagOn -> RegistrationAnswer(STATUS_NOT_FOUND)
            sender == null -> unauthorized()
            else -> report(body(), sender, sandboxesOn)
        }
    }

    private fun unauthorized(): RegistrationAnswer =
        RegistrationAnswer(
            STATUS_UNAUTHORIZED,
            answerJson(
                "The request has no bearer token that Undercurrent accepts.",
                "Send the service account token of an allowed subject as a bearer " +
                    "token, with the audience undercurrent-registration.",
            ),
        )

    private fun report(
        bytes: ByteArray,
        sender: RegistrationSender,
        sandboxesOn: Boolean,
    ): RegistrationAnswer =
        when {
            bytes.size > MAX_BYTES -> tooLarge()
            else -> parse(bytes)?.let { record(it, sender, sandboxesOn) } ?: notJson()
        }

    private fun productRefused(): RegistrationAnswer {
        log("A registration report was refused at /product by the rule $PRODUCT_RULE.")
        return RegistrationAnswer(
            STATUS_FORBIDDEN,
            answerJson(
                "The subject of the token may not write the product that the report names.",
                "Send a report for a product this subject may write, or add the product to " +
                    "UNDERCURRENT_REGISTRATION_SUBJECTS as subject=product, then post again.",
                mapOf("rule" to PRODUCT_RULE),
            ),
        )
    }

    private fun tooLarge(): RegistrationAnswer =
        RegistrationAnswer(
            STATUS_PAYLOAD_TOO_LARGE,
            answerJson(
                "The body is over 16 KiB.",
                "Send a body of at most 16 KiB, such as fewer requests.",
            ),
        )

    private fun notJson(): RegistrationAnswer =
        RegistrationAnswer(
            STATUS_BAD_REQUEST,
            answerJson(
                "The body is not JSON.",
                "Send one JSON object with the fields that the lane subject layout or the " +
                    "sandbox report layout names.",
            ),
        )

    private fun parse(bytes: ByteArray): JsonNode? =
        try {
            MAPPER.readTree(bytes).takeUnless { it.isMissingNode }
        } catch (_: JacksonException) {
            null
        }

    private fun record(
        json: JsonNode,
        sender: RegistrationSender,
        sandboxesOn: Boolean,
    ): RegistrationAnswer {
        val layout = layoutOf(json, sandboxesOn)
        val refusals = refusalsOf(json, sandboxesOn)
        return when {
            refusals.isNotEmpty() -> unprocessable(refusals, layout)
            !sender.writes(json.path("product").asString()) -> productRefused()
            else -> store(json, layout)
        }
    }

    private fun refusalsOf(
        json: JsonNode,
        sandboxesOn: Boolean,
    ): List<RegistrationRefusal> {
        if (isSandboxReport(json, sandboxesOn)) {
            val sandbox =
                SandboxReportCheck.check(json).map {
                    RegistrationRefusal(it.pointer, it.rule, it.fix)
                }
            return if (sandbox.isNotEmpty()) sandbox else RegistrationCheck.check(json, now())
        }
        val layout =
            LaneSubjectCheck.check(json).map { RegistrationRefusal(it.pointer, it.rule, it.fix) }
        return if (layout.isNotEmpty()) layout else RegistrationCheck.check(json, now())
    }

    private fun store(
        json: JsonNode,
        layout: String,
    ): RegistrationAnswer =
        when (val result = appender.append(json)) {
            AppendResult.Appended -> {
                RegistrationAnswer(STATUS_ACCEPTED)
            }

            is AppendResult.Refused -> {
                unprocessable(
                    listOf(RegistrationRefusal("", "append-refused", APPEND_REFUSED_FIX)),
                    layout,
                )
            }

            is AppendResult.Unavailable -> {
                unavailableAnswer(result.reason, DATABASE_DOWN_FIX)
            }
        }

    private fun unprocessable(
        refusals: List<RegistrationRefusal>,
        layout: String,
    ): RegistrationAnswer {
        refusals.forEach { refusal ->
            log(
                "A registration report was refused at ${refusal.pointer} by the rule ${refusal.rule}."
            )
        }
        return RegistrationAnswer(
            STATUS_UNPROCESSABLE,
            answerJson(
                "The body breaks the $layout. Each refusal names its pointer and rule.",
                "Change each refused field as its fix says, then post again.",
                mapOf(
                    "refusals" to
                        refusals.map {
                            mapOf("pointer" to it.pointer, "rule" to it.rule, "fix" to it.fix)
                        }
                ),
            ),
        )
    }
}

private fun layoutOf(
    json: JsonNode,
    sandboxesOn: Boolean,
): String = if (isSandboxReport(json, sandboxesOn)) SANDBOX_LAYOUT else LANE_SUBJECT_LAYOUT

private fun isSandboxReport(
    json: JsonNode,
    sandboxesOn: Boolean,
): Boolean = sandboxesOn && json.path("kind").asString() == SANDBOX_KIND
