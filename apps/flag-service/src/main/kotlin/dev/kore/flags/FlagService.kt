package dev.kore.flags

import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.time.LocalDate
import java.time.OffsetDateTime

data class Outcome(val status: HttpStatus, val body: String, val replayed: Boolean = false)

@Service
class FlagService(
    private val store: FlagStore,
    private val log: ChangeLog,
    private val transactions: TransactionTemplate,
    private val json: JsonMapper,
    private val clock: Clock,
) {
    fun declare(caller: Caller, app: String, flag: String, body: JsonNode, idempotencyKey: String, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT)
        val kind = text(body, "kind")
        val state =
            FlagState(
                app, flag, kind, text(body, "owner"), text(body, "safety_pattern"),
                LocalDate.parse(text(body, "expires_on")), text(body, "digest"), 0, 1, null,
            )
        return transactions.execute {
            val now = OffsetDateTime.now(clock)
            store.insert(state, now)
            val response = json.writeValueAsString(state.view())
            log.append(
                ChangeRow(
                    app, flag, "declare", now, caller, "declared from the release manifest", null, null, null, 0, 1,
                    idempotencyKey, requestHash, 201, response,
                ),
            )
            Outcome(HttpStatus.CREATED, response)
        }
    }

    private fun text(body: JsonNode, field: String): String =
        body.path(field).takeIf { it.isString }?.stringValue()
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the text field \"$field\".")
}
