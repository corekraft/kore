package dev.kore.lanes.wayfinder.turns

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
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

data class StartedSlice(val slice: String, val text: String, val version: Long)

sealed interface StartOutcome {
    data class Started(val slice: String, val text: String, val version: Long) : StartOutcome

    data class Replayed(val slice: String, val text: String, val version: Long) : StartOutcome

    data class Refused(val status: HttpStatus, val error: ErrorBody) : StartOutcome
}

fun interface SliceWrite {
    fun append(key: String, kind: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend
}

class SliceStarts(private val changes: ChangeLog, private val write: SliceWrite) {
    @Synchronized
    fun start(slice: String, key: String, caller: String, version: Long): StartOutcome {
        val current = changes.lastVersion()
        val log = changes.read(current)
        log.firstOrNull { it.kind == SLICE_STARTED && it.body.isSlice(slice) && it.body[KEY] == key && it.caller == caller }
            ?.let { return replayed(slice, it) }
        if (version != current) return refused(versionStale(version, current))
        val accepted = log.lastOrNull { it.kind == SLICE_ACCEPTED && it.body.isSlice(slice) } ?: return refused(notAccepted(slice))
        val text = accepted.body[TEXT] as? String ?: return refused(notAccepted(slice))
        if (accepted.body["blockers"] !is List<*>) return refused(blockersUnreadable(slice))
        log.firstOrNull { it.kind == SLICE_STARTED && it.body.isSlice(slice) }
            ?.let { return refused(alreadyStarted(slice, it.version)) }
        val blockers = openBlockers(log, slice)
        if (blockers.isNotEmpty()) return refused(openBlocker(slice, blockers))
        return when (val appended = write.append(key, SLICE_STARTED, mapOf("slice" to slice, TEXT to text, KEY to key), caller, current)) {
            is KeyedAppend.Stored -> StartOutcome.Started(slice, text, appended.change.version)
            is KeyedAppend.Replayed -> StartOutcome.Replayed(slice, text, appended.change.version)
            is KeyedAppend.Refused ->
                if (appended.error.code == VERSION_STALE) refused(raced(slice)) else refused(appended.error)
        }
    }

    private fun openBlockers(log: List<StoredChange>, slice: String): List<String> {
        val finished = log.filter { it.kind == SLICE_FINISHED }.map { it.body["slice"].toString() }.toSet()
        val open = linkedSetOf<String>()
        log.filter { it.kind in BLOCKER_KINDS && it.body.isSlice(slice) }.forEach {
            when (it.kind) {
                SLICE_ACCEPTED -> (it.body["blockers"] as? List<*>)?.forEach { blocker -> open.add(blocker.toString()) }
                BLOCKER_ADDED -> open.add(it.body["blocker"].toString())
                else -> open.remove(it.body["blocker"].toString())
            }
        }
        return open.filter { it !in finished }
    }

    private fun replayed(slice: String, started: StoredChange) = StartOutcome.Replayed(slice, started.body[TEXT] as String, started.version)

    private fun refused(error: ErrorBody) = StartOutcome.Refused(HttpStatus.CONFLICT, error)

    private fun notAccepted(slice: String) =
        ErrorBody(
            code = "slice-not-accepted",
            message = "The slice `$slice` has no accepted text in the change log, so Wayfinder has no text to start it with. Nothing was stored.",
            next = "Have the owner or the product envoy accept the slice `$slice`, then call the start of `$slice` again.",
        )

    private fun blockersUnreadable(slice: String) =
        ErrorBody(
            code = "blockers-unreadable",
            message = "The accepted text of `$slice` has no list of blockers, so Wayfinder cannot tell whether the slice is blocked. Nothing was stored.",
            next = "Accept the slice `$slice` again with its blockers as a list, then call the start of `$slice` again.",
        )

    private fun alreadyStarted(slice: String, version: Long) =
        ErrorBody(
            code = "slice-already-started",
            message = "The slice `$slice` already started at version $version, so its text is final. Nothing was stored.",
            next = "Only the caller that started `$slice`, with the same Idempotency-Key, gets its text again. To start another slice, call the start of that slice.",
        )

    private fun openBlocker(slice: String, blockers: List<String>) =
        ErrorBody(
            code = "open-blocker",
            message = "The slice `$slice` has open blockers: ${blockers.joinToString(", ") { "`$it`" }}. A slice starts only when each blocker is finished or removed. Nothing was stored.",
            next = "Finish each blocker first, or remove it from `$slice` with a blocker-removed change. Then call the start of `$slice` again.",
        )

    private fun versionStale(asked: Long, current: Long) =
        ErrorBody(
            code = "version-stale",
            message = "The call starts from version $asked, but the log is at version $current, so nothing was stored.",
            next = "Read GET /wayfinder, then call the start again with the version it gives. The same Idempotency-Key can be used, because nothing was stored.",
        )

    private fun raced(slice: String) =
        ErrorBody(
            code = "start-raced",
            message = "Another change was stored while the start of `$slice` ran, so nothing was stored.",
            next = "Read GET /wayfinder, then call the start of `$slice` again with the version it gives and the same Idempotency-Key.",
        )

    private fun Map<String, Any?>.isSlice(slice: String) = this["slice"]?.toString() == slice

    companion object {
        const val SLICE_STARTED = "slice-started"
        const val SLICE_ACCEPTED = "slice-accepted"
        const val SLICE_FINISHED = "slice-finished"
        const val BLOCKER_ADDED = "blocker-added"
        const val BLOCKER_REMOVED = "blocker-removed"
        private val BLOCKER_KINDS = setOf(SLICE_ACCEPTED, BLOCKER_ADDED, BLOCKER_REMOVED)
        private const val VERSION_STALE = "version-stale"
        private const val TEXT = "text"
        private const val KEY = "key"
    }
}

@Configuration(proxyBeanMethods = false)
class SliceStartsConfiguration {
    @Bean
    fun sliceStarts(changes: ChangeLog, jdbc: ObjectProvider<JdbcTemplate>): SliceStarts {
        val database = jdbc.getIfAvailable()?.takeIf { it.dataSource != null }
        val write = if (database == null) {
            SliceWrite { _, _, _, _, _ -> KeyedAppend.Refused(ErrorBody("not-enabled", "No Lanes database is set, so a slice start has no storage. Set spring.datasource.url to the Lanes database.", "Start Lanes with spring.datasource.url set to the Lanes database, then call the start again.")) }
        } else {
            val keys = ChangeKeys(database, Clock.systemUTC())
            SliceWrite { key, kind, body, caller, expectedVersion -> keys.append(key, kind, body, caller, expectedVersion) }
        }
        return SliceStarts(changes, write)
    }
}

@RestController
class StartSliceController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val starts: SliceStarts,
) {
    @PostMapping("/wayfinder/slices/{slice}/start")
    fun start(
        @PathVariable slice: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String?,
        @RequestParam("version", required = false) version: Long?,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, MAKE_CLAIM_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val caller = (verdict as GateVerdict.Admitted).identity
        if (idempotencyKey.isNullOrEmpty() || idempotencyKey.length > MAX_KEY_CHARACTERS) {
            return ResponseEntity.badRequest().body(badKey())
        }
        if (version == null) return ResponseEntity.badRequest().body(badVersion())
        return try {
            when (val outcome = starts.start(slice, idempotencyKey, caller, version)) {
                is StartOutcome.Started ->
                    ResponseEntity.status(HttpStatus.CREATED).body(StartedSlice(outcome.slice, outcome.text, outcome.version))
                is StartOutcome.Replayed ->
                    ResponseEntity.ok(StartedSlice(outcome.slice, outcome.text, outcome.version))
                is StartOutcome.Refused -> ResponseEntity.status(outcome.status).body(outcome.error)
            }
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }
    }

    private fun badVersion() =
        ErrorBody(
            code = "bad-request",
            message = "The call has no version. Send the query parameter version with the version that GET /wayfinder gives. Nothing was stored.",
            next = "Read GET /wayfinder, then call the start again with ?version=<that version>.",
        )

    private fun badKey() =
        ErrorBody(
            code = "bad-request",
            message = "The call has no Idempotency-Key header, or its key is empty or longer than $MAX_KEY_CHARACTERS characters. Nothing was stored.",
            next = "Send the call again with an Idempotency-Key header of 1 to $MAX_KEY_CHARACTERS characters. Use the same key on each retry of the same start.",
        )

    companion object {
        const val MAKE_CLAIM_SCOPE = "make-claim"
        private const val MAX_KEY_CHARACTERS = 64
    }
}
