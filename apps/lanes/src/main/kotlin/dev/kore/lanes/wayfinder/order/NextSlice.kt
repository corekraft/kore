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

data class NextSliceAnswer(val slice: String, val reason: String, val version: Long)

class UnreadableChange(val version: Long, val kind: String, val field: String) : RuntimeException("The field `$field` of change version $version of kind `$kind` cannot be read.")

@Component
class NextSlice(private val changes: ChangeLog, private val rules: List<OrderRule>) {
    fun next(goal: String): NextSliceAnswer? {
        val version = changes.lastVersion()
        val board = SliceBoard.of(changes.read(version))
        val ordered = rules.fold(board.openSlicesOf(goal)) { slices, rule -> rule.order(slices, board) }
        val first = ordered.firstOrNull() ?: return null
        return NextSliceAnswer(first, Reason.of(ordered, board), version)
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
        } catch (unreadable: UnreadableChange) {
            ResponseEntity.status(HttpStatus.CONFLICT).body(unreadableChange(unreadable))
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }

    private fun noOpenSlice(goal: String) = ErrorBody(
        code = "no-open-slice",
        message = "Goal `$goal` has no slice that is open, not started and free of open blockers, so Lanes gives no next slice.",
        next = "Read GET /wayfinder to see the version, then accept a slice for goal `$goal` or finish the open ones, then call this route again.",
    )

    private fun unreadableChange(unreadable: UnreadableChange) = ErrorBody(
        code = "unreadable-change",
        message = "Lanes cannot read the field `${unreadable.field}` of change version ${unreadable.version} of kind `${unreadable.kind}`, so it gives no next slice for any goal.",
        next = "Set the field `${unreadable.field}` of row ${unreadable.version} in the table wayfinder_changes of the Lanes database to a text or number id (a list of them for `blockers`), then call this route again. Only an operator with database access to Lanes can do this. Lanes gives no next slice until the row reads.",
    )

    companion object {
        const val PATH = "/wayfinder/goals/{goal}/next"
    }
}

private class SliceBoard : WaitCounts {
    private val goalOf = linkedMapOf<String, String>()
    private val blockersOf = mutableMapOf<String, MutableSet<String>>()
    private val started = mutableSetOf<String>()
    private val finished = mutableSetOf<String>()

    override fun countOf(slice: String): Int =
        goalOf.keys.count { waiter -> waiter != slice && waiter !in finished && waitsThrough(waiter, slice, mutableSetOf()) }

    fun openSlicesOf(goal: String): List<String> =
        goalOf.filter { (slice, sliceGoal) -> sliceGoal == goal && isOpen(slice) }.keys.toList()

    private fun isOpen(slice: String): Boolean =
        slice !in finished && slice !in started && blockersOf[slice].orEmpty().all { it in finished }

    private fun waitsThrough(waiter: String, target: String, seen: MutableSet<String>): Boolean =
        blockersOf[waiter].orEmpty().any { blocker ->
            blocker !in finished && (blocker == target || (seen.add(blocker) && waitsThrough(blocker, target, seen)))
        }

    fun apply(change: StoredChange) {
        when (change.kind) {
            "slice-accepted" -> {
                val slice = idOf(change, "slice")
                goalOf[slice] = idOf(change, "goal")
                blockersOf.getOrPut(slice) { mutableSetOf() }.addAll(blockersIn(change))
            }
            "blocker-added" -> blockersOf.getOrPut(idOf(change, "slice")) { mutableSetOf() }.add(idOf(change, "blocker"))
            "blocker-removed" -> blockersOf[idOf(change, "slice")]?.remove(idOf(change, "blocker"))
            "slice-started" -> started.add(idOf(change, "slice"))
            "slice-given-back" -> started.remove(idOf(change, "slice"))
            "slice-finished" -> finished.add(idOf(change, "slice"))
        }
    }

    companion object {
        fun of(history: List<StoredChange>): SliceBoard = SliceBoard().also { board -> history.forEach(board::apply) }

        private fun textOf(value: Any?): String? = (value as? String) ?: (value as? Number)?.toString()

        private fun idOf(change: StoredChange, field: String): String =
            textOf(change.body[field]) ?: throw UnreadableChange(change.version, change.kind, field)

        private fun blockersIn(change: StoredChange): List<String> {
            val values = change.body["blockers"] as? List<*>
                ?: throw UnreadableChange(change.version, change.kind, "blockers")
            return values.map { textOf(it) ?: throw UnreadableChange(change.version, change.kind, "blockers") }
        }
    }
}
