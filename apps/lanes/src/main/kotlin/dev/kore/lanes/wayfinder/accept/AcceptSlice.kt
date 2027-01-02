package dev.kore.lanes.wayfinder.accept

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.queues.IDEMPOTENCY_KEY_HEADER
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeKeys
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.ChangeLogUnavailable
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.StoredChange
import dev.kore.lanes.wayfinder.WayfinderController
import java.time.Clock
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class AcceptReceipt(val issue: Int, val version: Long)

data class AcceptedSlice(
    val issue: Int, val goal: String, val title: String, val text: String,
    val files: List<String>, val blockers: List<Int>, val by: String, val version: Long,
)

sealed interface AcceptOutcome {
    data class Stored(val receipt: AcceptReceipt) : AcceptOutcome

    data class Refused(val status: HttpStatus, val error: ErrorBody) : AcceptOutcome
}

interface AcceptWrites {
    fun lastVersion(): Long

    fun read(upToVersion: Long): List<StoredChange>

    fun append(key: String, kind: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend
}

class KeyedAcceptWrites(private val changes: ChangeLog, private val keys: ChangeKeys?) : AcceptWrites {
    override fun lastVersion(): Long = changes.lastVersion()

    override fun read(upToVersion: Long): List<StoredChange> = changes.read(upToVersion)

    override fun append(key: String, kind: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend =
        keys?.append(key, kind, body, caller, expectedVersion) ?: KeyedAppend.Stored(changes.append(kind, body, caller))
}

data class AcceptCall(val slice: SliceText, val version: Long)

class AcceptSlice(private val rules: AcceptRules, private val writes: AcceptWrites) {
    fun accept(call: AcceptCall, caller: String, key: String): AcceptOutcome {
        val slice = call.slice
        rules.refusalOf(slice)?.let { return AcceptOutcome.Refused(HttpStatus.UNPROCESSABLE_CONTENT, it) }
        val body = mapOf(
            "slice" to slice.issue, "goal" to slice.goal, "title" to slice.title, "text" to slice.text,
            "files" to slice.files, "blockers" to slice.blockers, "by" to caller,
        )
        return when (val appended = writes.append(key, KIND, body, caller, call.version)) {
            is KeyedAppend.Stored -> AcceptOutcome.Stored(AcceptReceipt(slice.issue, appended.change.version))
            is KeyedAppend.Replayed -> AcceptOutcome.Stored(AcceptReceipt(slice.issue, appended.change.version))
            is KeyedAppend.Refused -> AcceptOutcome.Refused(statusOf(appended.error), appended.error)
        }
    }

    fun copyOf(issue: Int): AcceptedSlice? =
        writes.read(writes.lastVersion())
            .lastOrNull { it.kind == KIND && (it.body["slice"] as? Number)?.toInt() == issue }
            ?.let { stored ->
                val body = stored.body
                AcceptedSlice(
                    issue, body["goal"] as String, body["title"] as String, body["text"] as String,
                    (body["files"] as List<*>).map { it as String },
                    (body["blockers"] as List<*>).map { (it as Number).toInt() },
                    body["by"] as String, stored.version,
                )
            }

    private fun statusOf(error: ErrorBody): HttpStatus =
        if (error.code == "version-stale") HttpStatus.CONFLICT else HttpStatus.BAD_REQUEST

    companion object {
        const val KIND = "slice-accepted"
    }
}

@RestController
class AcceptSliceController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val slices: AcceptSlice,
) {
    @PostMapping(PATH)
    fun accept(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, ACCEPT_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val caller = (verdict as GateVerdict.Admitted).identity
        val (key, call) = try {
            requireIdempotencyKey(idempotencyKey) to parseAcceptCall(body)
        } catch (refusal: AcceptRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        return try {
            when (val outcome = slices.accept(call, caller, key)) {
                is AcceptOutcome.Stored -> ResponseEntity.ok(outcome.receipt)
                is AcceptOutcome.Refused -> ResponseEntity.status(outcome.status).body(outcome.error)
            }
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }
    }

    @GetMapping(COPY_PATH)
    fun copyOf(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @PathVariable issue: Int,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        return try {
            slices.copyOf(issue)?.let { ResponseEntity.ok(it) }
                ?: ResponseEntity.status(HttpStatus.NOT_FOUND).body(
                    ErrorBody(
                        "not-found",
                        "No slice of issue $issue was accepted, so Lanes holds no copy of its text.",
                        "Accept the slice with POST $PATH, or check the issue number, then call this route again.",
                    ),
                )
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }
    }

    companion object {
        const val PATH = "/wayfinder/slices"
        const val COPY_PATH = "/wayfinder/slices/{issue}"
        const val ACCEPT_SCOPE = "accept-work"
        const val READ_SCOPE = "read"
    }
}

@Configuration(proxyBeanMethods = false)
class AcceptConfiguration {
    @Bean
    fun acceptRules(rules: ObjectProvider<AcceptRule>): AcceptRules = AcceptRules(rules.orderedStream().toList())

    @Bean
    fun acceptWrites(changes: ChangeLog, jdbc: ObjectProvider<JdbcTemplate>): AcceptWrites {
        val database = jdbc.getIfAvailable()?.takeIf { it.dataSource != null }
        return KeyedAcceptWrites(changes, database?.let { ChangeKeys(it, Clock.systemUTC()) })
    }

    @Bean
    fun acceptSlice(rules: AcceptRules, writes: AcceptWrites): AcceptSlice = AcceptSlice(rules, writes)
}

private class AcceptRefused(val error: ErrorBody) : RuntimeException(error.message)

private fun refuse(message: String, next: String): Nothing = throw AcceptRefused(ErrorBody("bad-request", message, next))

private const val MAX_KEY_CHARACTERS = 64

private fun requireIdempotencyKey(header: String?): String {
    if (header.isNullOrEmpty() || header.length > MAX_KEY_CHARACTERS) {
        refuse(
            "The Idempotency-Key header is missing or longer than $MAX_KEY_CHARACTERS characters. Send the header with a key of 1 to $MAX_KEY_CHARACTERS characters.",
            "Send the call again with an Idempotency-Key header of 1 to $MAX_KEY_CHARACTERS characters.",
        )
    }
    return header
}

private val json = JsonMapper.builder().build()

fun parseAcceptCall(body: String?): AcceptCall {
    val node = try {
        json.readTree(body ?: "")
    } catch (failure: JacksonException) {
        null
    }
    if (node == null || !node.isObject) {
        refuse(
            "The body is not a JSON object with the fields issue, goal, title, text, files, blockers and version.",
            "Send the call again with a JSON object that holds those fields.",
        )
    }
    val slice = SliceText(
        issue = field(node, "issue", "a whole number of 1 or more", ::isWholeNumber).asInt(),
        goal = field(node, "goal", "non-blank text", ::isText).asString(),
        title = field(node, "title", "non-blank text", ::isText).asString(),
        text = field(node, "text", "non-blank text", ::isText).asString(),
        files = field(node, "files", "a list of text values", ::isTextList).values().map { it.asString() },
        blockers = field(node, "blockers", "a list of whole numbers of 1 or more", ::isWholeNumberList).values().map { it.asInt() },
    )
    val version = field(node, "version", "a whole number of 0 or more, as GET /wayfinder gives it", ::isVersion).asLong()
    return AcceptCall(slice, version)
}

private fun field(node: JsonNode, name: String, shape: String, valid: (JsonNode) -> Boolean): JsonNode {
    val value = node.get(name)
    if (value == null || !valid(value)) {
        refuse(
            "The body has no valid value for `$name`. Send the field $name as $shape.",
            "Add the field `$name` to the body, as $shape, then send the call again.",
        )
    }
    return value
}

private fun isText(node: JsonNode) = node.isString && node.asString().isNotBlank()

private fun isWholeNumber(node: JsonNode) = node.isIntegralNumber && node.canConvertToInt() && node.asInt() >= 1

private fun isVersion(node: JsonNode) = node.isIntegralNumber && node.canConvertToLong() && node.asLong() >= 0

private fun isTextList(node: JsonNode) = node.isArray && node.values().all(::isText)

private fun isWholeNumberList(node: JsonNode) = node.isArray && node.values().all(::isWholeNumber)
