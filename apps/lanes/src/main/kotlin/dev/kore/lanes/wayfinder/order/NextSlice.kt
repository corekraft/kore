package dev.kore.lanes.wayfinder.order

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.ChangeLogUnavailable
import dev.kore.lanes.wayfinder.StoredChange
import dev.kore.lanes.wayfinder.WayfinderController
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

data class NextSliceAnswer(val slice: String, val version: Long)

@Component
class NextSlice(private val changes: ChangeLog, private val rules: List<OrderRule>) {
    fun next(goal: String): NextSliceAnswer? {
        val version = changes.lastVersion()
        val open = SliceBoard.of(changes.read(version)).openSlicesOf(goal)
        val first = rules.fold(open) { ordered, rule -> rule.order(ordered) }.firstOrNull() ?: return null
        return NextSliceAnswer(first, version)
    }
}

@RestController
class NextSliceController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val nextSlice: NextSlice,
) {
    @GetMapping(PATH)
    fun next(
        @PathVariable goal: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        return when (val verdict = gate.check(authorization, WayfinderController.READ_SCOPE)) {
            is GateVerdict.Admitted -> answer(goal)
            is GateVerdict.Refused -> ResponseEntity.status(verdict.status).body(verdict.error)
        }
    }

    private fun answer(goal: String): ResponseEntity<*> =
        try {
            nextSlice.next(goal)?.let { ResponseEntity.ok(it) }
                ?: ResponseEntity.status(HttpStatus.NOT_FOUND).body(noOpenSlice(goal))
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }

    private fun noOpenSlice(goal: String) = ErrorBody(
        code = "no-open-slice",
        message = "Goal `$goal` has no slice that is open, not started and free of open blockers, so Lanes gives no next slice.",
        next = "Read GET /wayfinder to see the version, then accept a slice for goal `$goal` or finish the open ones, then call this route again.",
    )

    companion object {
        const val PATH = "/wayfinder/goals/{goal}/next"
    }
}

private class SliceBoard {
    private val goalOf = linkedMapOf<String, String>()
    private val blockersOf = mutableMapOf<String, MutableSet<String>>()
    private val started = mutableSetOf<String>()
    private val finished = mutableSetOf<String>()
    private val unreadable = mutableSetOf<String>()

    fun openSlicesOf(goal: String): List<String> =
        goalOf.filter { (slice, sliceGoal) -> sliceGoal == goal && isOpen(slice) }.keys.toList()

    private fun isOpen(slice: String): Boolean =
        slice !in unreadable && slice !in finished && slice !in started && blockersOf[slice].orEmpty().all { it in finished }

    fun apply(change: StoredChange) {
        val body = change.body
        when (change.kind) {
            "slice-accepted" -> {
                val slice = textOf(body, "slice") ?: return
                goalOf[slice] = textOf(body, "goal") ?: return
                val blockers = blockersIn(body)
                if (blockers == null) unreadable.add(slice) else blockersOf.getOrPut(slice) { mutableSetOf() }.addAll(blockers)
            }
            "blocker-added", "blocker-removed" -> {
                val slice = textOf(body, "slice") ?: return
                val blocker = textOf(body, "blocker")
                if (blocker == null) {
                    unreadable.add(slice)
                } else if (change.kind == "blocker-added") {
                    blockersOf.getOrPut(slice) { mutableSetOf() }.add(blocker)
                } else {
                    blockersOf[slice]?.remove(blocker)
                }
            }
            "slice-started" -> textOf(body, "slice")?.let { started.add(it) }
            "slice-given-back" -> textOf(body, "slice")?.let { started.remove(it) }
            "slice-finished" -> textOf(body, "slice")?.let { finished.add(it) }
        }
    }

    companion object {
        fun of(history: List<StoredChange>): SliceBoard = SliceBoard().also { board -> history.forEach(board::apply) }

        private fun textOf(body: Map<String, Any?>, key: String): String? = body[key] as? String

        private fun blockersIn(body: Map<String, Any?>): List<String>? {
            val values = body["blockers"] as? List<*> ?: return null
            return values.map { it as? String ?: return null }
        }
    }
}
