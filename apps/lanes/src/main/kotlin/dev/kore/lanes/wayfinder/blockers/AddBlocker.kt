package dev.kore.lanes.wayfinder.blockers

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeKeys
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.ChangeLogUnavailable
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.StoredChange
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
import tools.jackson.databind.json.JsonMapper

fun interface KeyedChangeWriter {
    fun append(key: String, kind: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend
}

data class SliceLinks(val slice: String, val version: Long, val blockers: List<Any>, val waiting: List<Any>)

data class BlockerAdded(val slice: String, val blocker: Any, val version: Long)

sealed interface AddOutcome {
    data class Added(val slice: String, val blocker: Any, val version: Long) : AddOutcome
    data class Refused(val error: ErrorBody) : AddOutcome
}

sealed interface LinksOutcome {
    data class Found(val links: SliceLinks) : LinksOutcome
    data class UnknownSlice(val error: ErrorBody) : LinksOutcome
}

class AddBlocker(private val changes: ChangeLog, private val keyed: KeyedChangeWriter) {
    fun add(slice: String, key: String, blocker: Any, version: Long, caller: String): AddOutcome {
        val log = changes.read(changes.lastVersion())
        if (!isAccepted(slice, log)) return AddOutcome.Refused(unknownSlice(slice, "Lanes stored no blocker."))
        if (!isAccepted(blocker.toString(), log)) return AddOutcome.Refused(unknownSlice(blocker.toString(), "Lanes stored no blocker."))
        return when (val answer = keyed.append(key, BLOCKER_ADDED, linkedMapOf("slice" to slice, "blocker" to blocker), caller, version)) {
            is KeyedAppend.Stored -> AddOutcome.Added(slice, blocker, answer.change.version)
            is KeyedAppend.Replayed -> AddOutcome.Added(slice, blocker, answer.change.version)
            is KeyedAppend.Refused -> AddOutcome.Refused(answer.error)
        }
    }

    fun linksOf(slice: String): LinksOutcome {
        val log = changes.read(changes.lastVersion())
        if (!isAccepted(slice, log)) return LinksOutcome.UnknownSlice(unknownSlice(slice, "it has no blockers to show."))
        val links = log.flatMap(::linksIn).distinctBy { it.first.toString() to it.second.toString() }
        val blockers = links.filter { it.first.toString() == slice }.map { it.second }
        val waiting = links.filter { it.second.toString() == slice }.map { it.first }
        return LinksOutcome.Found(SliceLinks(slice, log.lastOrNull()?.version ?: 0L, blockers, waiting))
    }

    private fun linksIn(change: StoredChange): List<Pair<Any, Any>> {
        val slice = change.body["slice"] ?: return emptyList()
        val blockers = if (change.kind == SLICE_ACCEPTED) change.body["blockers"] as? List<*> else listOfNotNull(change.body["blocker"])
        return if (change.kind == BLOCKER_ADDED || change.kind == SLICE_ACCEPTED) blockers.orEmpty().filterNotNull().map { slice to it } else emptyList()
    }

    private fun isAccepted(slice: String, log: List<StoredChange>): Boolean = log.any { it.kind == SLICE_ACCEPTED && it.body["slice"]?.toString() == slice }

    private fun unknownSlice(slice: String, outcome: String) =
        ErrorBody(
            code = "unknown-slice",
            message = "No slice `$slice` has an accepted change in the Wayfinder change log, so $outcome",
            next = "Send the id of an accepted slice, or accept the slice first, then try again. GET /wayfinder shows the version of the log.",
        )

    companion object {
        const val BLOCKER_ADDED = "blocker-added"
        const val SLICE_ACCEPTED = "slice-accepted"
    }
}

class BlockerRefused(val error: ErrorBody) : RuntimeException(error.message)

data class AddBlockerRequest(val blocker: Any, val version: Long)

private val json = JsonMapper.builder().build()

fun blockerKeyOf(header: String?): String {
    if (header.isNullOrEmpty()) {
        refuse(
            "The call has no Idempotency-Key header. Send the header with a new key for each new blocker.",
            "Send the request again with an Idempotency-Key header, and the same key on each retry of the same blocker.",
        )
    }
    return header
}

fun parseAddBlocker(body: String?): AddBlockerRequest {
    if (body.isNullOrBlank()) refuse(NO_BODY, NO_BODY_NEXT)
    val node = try {
        json.readTree(body)
    } catch (failure: JacksonException) {
        refuse("The body is not valid JSON. Send a JSON object with the fields blocker and version.", NO_BODY_NEXT)
    }
    val blockerNode = node.get("blocker")
    val blocker: Any =
        when {
            blockerNode == null -> refuse("The body has no blocker. Send the field blocker as a slice id, such as 10070 or define-kinds.", NO_BODY_NEXT)
            blockerNode.isIntegralNumber && blockerNode.canConvertToLong() -> blockerNode.asLong()
            blockerNode.isTextual && blockerNode.asString().isNotBlank() -> blockerNode.asString()
            else -> refuse("The field blocker is not a slice id. Send a whole number such as 10070, or a slug such as define-kinds.", NO_BODY_NEXT)
        }
    val versionNode = node.get("version")
    if (versionNode == null || !versionNode.isIntegralNumber || !versionNode.canConvertToLong() || versionNode.asLong() < 0) {
        refuse("The field version is missing or is not a whole number of zero or more. Send the version that GET /wayfinder/slices/{issue}/blockers returned.", NO_BODY_NEXT)
    }
    return AddBlockerRequest(blocker, versionNode.asLong())
}

private const val NO_BODY = "The call has no body. Send a JSON object with the fields blocker and version."
private const val NO_BODY_NEXT = "Read GET /wayfinder/slices/{issue}/blockers, then send the blocker again with its version."

private fun refuse(message: String, next: String): Nothing =
    throw BlockerRefused(ErrorBody(code = "bad-request", message = message, next = next))

@RestController
class BlockersController(
    private val blockers: AddBlocker,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @PostMapping(PATH)
    fun add(
        @PathVariable issue: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, ORDER_QUEUE_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val admitted = verdict as GateVerdict.Admitted
        val key = try {
            blockerKeyOf(idempotencyKey)
        } catch (refusal: BlockerRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        val request = try {
            parseAddBlocker(body)
        } catch (refusal: BlockerRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        return try {
            when (val outcome = blockers.add(issue, key, request.blocker, request.version, admitted.identity)) {
                is AddOutcome.Added -> ResponseEntity.ok(BlockerAdded(outcome.slice, outcome.blocker, outcome.version))
                is AddOutcome.Refused -> ResponseEntity.status(statusOf(outcome.error.code)).body(outcome.error)
            }
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }
    }

    @GetMapping(PATH)
    fun links(
        @PathVariable issue: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        return try {
            when (val outcome = blockers.linksOf(issue)) {
                is LinksOutcome.Found -> ResponseEntity.ok(outcome.links)
                is LinksOutcome.UnknownSlice -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(outcome.error)
            }
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }
    }

    private fun statusOf(code: String): HttpStatus =
        when (code) {
            "key-empty" -> HttpStatus.BAD_REQUEST
            "unknown-slice" -> HttpStatus.NOT_FOUND
            else -> HttpStatus.CONFLICT
        }

    companion object {
        const val PATH = "/wayfinder/slices/{issue}/blockers"
        const val FLAG = "lanes-wayfinder"
        const val READ_SCOPE = "read"
        const val ORDER_QUEUE_SCOPE = "order-queue"
        const val IDEMPOTENCY_KEY_HEADER = "Idempotency-Key"
    }
}

@Configuration(proxyBeanMethods = false)
class BlockersConfiguration {
    @Bean
    fun addBlocker(changes: ChangeLog, jdbc: ObjectProvider<JdbcTemplate>): AddBlocker {
        val database = jdbc.getIfAvailable()
        val keyed =
            if (database == null || database.dataSource == null) {
                KeyedChangeWriter { _, _, _, _, _ -> throw ChangeLogUnavailable(NO_DATABASE) }
            } else {
                val keys = ChangeKeys(database, Clock.systemUTC())
                KeyedChangeWriter { key, kind, body, caller, version -> keys.append(key, kind, body, caller, version) }
            }
        return AddBlocker(changes, keyed)
    }

    private companion object {
        val NO_DATABASE = ErrorBody(
            code = "not-enabled", message = "No Lanes database is set, so the blockers of a slice have no storage. Set spring.datasource.url to the Lanes database.",
            next = "Start Lanes with spring.datasource.url set to the Lanes database, then call the route again.",
        )
    }
}
