package dev.kore.lanes.wayfinder.turns

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.ChangeLogUnavailable
import dev.kore.lanes.wayfinder.StoredChange
import dev.kore.lanes.wayfinder.WayfinderController
import dev.kore.lanes.wayfinder.accept.AcceptSlice
import dev.kore.lanes.wayfinder.accept.AcceptedSlice
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

data class Handoff(val slice: Int, val kind: String = "data", val text: String)

data class Packet(val goalBrief: String?, val slice: AcceptedSlice, val handoffs: List<Handoff>)

class Packets(private val changes: ChangeLog, private val accepted: AcceptSlice) {
    fun of(issue: Int): Packet? {
        val slice = accepted.copyOf(issue) ?: return null
        val log = changes.read(changes.lastVersion())
        val brief = log.lastOrNull { it.kind == GOAL_BRIEFED && it.body["goal"] == slice.goal }
            ?.body?.get("text") as String?
        val finished = log.filter { it.kind == SLICE_FINISHED }.mapNotNull { sliceOf(it) }.toSet()
        val handoffs = slice.blockers
            .filter { it in finished }
            .mapNotNull { blocker -> handoffOf(blocker, log) }
        return Packet(brief, slice, handoffs)
    }

    private fun handoffOf(blocker: Int, log: List<StoredChange>): Handoff? {
        val kept = log.lastOrNull { it.kind == HANDOFF_KEPT && sliceOf(it) == blocker } ?: return null
        return Handoff(slice = blocker, text = kept.body["text"] as String)
    }

    private fun sliceOf(change: StoredChange): Int? = (change.body["slice"] as? Number)?.toInt()

    companion object {
        const val GOAL_BRIEFED = "goal-briefed"
        const val SLICE_FINISHED = "slice-finished"
        const val HANDOFF_KEPT = "handoff-kept"
    }
}

@RestController
class PacketController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val packets: Packets,
) {
    @GetMapping(PATH)
    fun packet(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @PathVariable issue: Int,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, MAKE_CLAIM_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        return try {
            packets.of(issue)?.let { ResponseEntity.ok(it) }
                ?: ResponseEntity.status(HttpStatus.NOT_FOUND).body(noSlice(issue))
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }
    }

    private fun noSlice(issue: Int) =
        ErrorBody(
            code = "not-found",
            message = "No slice of issue $issue was accepted, so Lanes holds no packet for it.",
            next = "Accept the slice with POST /wayfinder/slices, or check the issue number, then call this route again.",
        )

    companion object {
        const val PATH = "/wayfinder/slices/{issue}/packet"
        const val MAKE_CLAIM_SCOPE = "make-claim"
    }
}

@Configuration(proxyBeanMethods = false)
class PacketConfiguration {
    @Bean
    fun packets(changes: ChangeLog, accepted: AcceptSlice): Packets = Packets(changes, accepted)
}
