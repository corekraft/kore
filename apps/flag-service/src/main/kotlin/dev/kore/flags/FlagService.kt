package dev.kore.flags

import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

data class Outcome(val status: HttpStatus, val body: String, val replayed: Boolean = false)

@Service
class FlagService(
    private val store: FlagStore,
    private val log: ChangeLog,
    private val transactions: TransactionTemplate,
    private val json: JsonMapper,
    private val clock: Clock,
) {
    fun declare(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val source = body.path("source").let { if (it.isMissingNode) "file" else text(body, "source") }
        if (source != "file" && source != "service") {
            throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"source\" must be \"file\" or \"service\".", detail = mapOf("source" to source))
        }
        val state =
            FlagState(
                app, flag, text(body, "kind"), source, text(body, "owner"), text(body, "safety_pattern"),
                date(body, "expires_on"), text(body, "digest"), 0, 1, null,
            )
        if (state.kind != "staged" && state.kind != "boolean") {
            throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"kind\" must be \"staged\" or \"boolean\".", detail = mapOf("kind" to state.kind))
        }
        return write(app, key, requestHash) { now ->
            if (store.find(app, flag) != null) {
                throw ApiException(
                    HttpStatus.CONFLICT, "FLAG_EXISTS",
                    "The flag $app/$flag is already declared. Read it with GET, and change its stage with advance or return.",
                    detail = mapOf("app" to app, "flag" to flag),
                )
            }
            store.insert(state, now)
            val response = json.writeValueAsString(state.view())
            Written(
                Outcome(HttpStatus.CREATED, response),
                ChangeRow(
                    app, flag, "declare", now, caller, "declared from the release manifest", null, null, null, 0, 1,
                    key, requestHash, 201, response,
                ),
            )
        }
    }

    private class Written(val outcome: Outcome, val change: ChangeRow)

    private fun write(app: String, key: String, requestHash: String, operation: (OffsetDateTime) -> Written): Outcome =
        transactions.execute {
            log.lock()
            val stored = log.replayOf(app, key)
            if (stored != null) {
                if (stored.requestHash != requestHash) {
                    throw ApiException(
                        HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT",
                        "The Idempotency-Key $key was used with another body. Send a new key for a new request.",
                        detail = mapOf("idempotency_key" to key),
                    )
                }
                Outcome(HttpStatus.valueOf(stored.status), stored.body, replayed = true)
            } else {
                val written = operation(OffsetDateTime.now(clock))
                log.append(written.change)
                written.outcome
            }
        }!!

    private fun requireKey(value: String?): String =
        value?.takeIf { it.isNotBlank() }
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "IDEMPOTENCY_KEY_REQUIRED", "Send the header Idempotency-Key on a write.")

    private fun parse(body: String?): JsonNode {
        val node =
            try {
                json.readTree(body ?: "")
            } catch (error: Exception) {
                null
            }
        if (node == null || !node.isObject) {
            throw ApiException(HttpStatus.BAD_REQUEST, "BODY_INVALID", "The body is not a JSON object.")
        }
        return node
    }

    private fun text(body: JsonNode, field: String): String =
        body.path(field).takeIf { it.isString }?.stringValue()
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the text field \"$field\".")

    private fun date(body: JsonNode, field: String): LocalDate =
        try {
            LocalDate.parse(text(body, field))
        } catch (error: DateTimeParseException) {
            throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"$field\" must be a date like 2027-01-31.")
        }
}
