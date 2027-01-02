package dev.kore.lanes.wayfinder.lanes

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.ChangeLogUnavailable
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.StoredChange
import dev.kore.lanes.wayfinder.WayfinderController
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

private data class ChangedLane(val lane: String, val product: String, val goal: String, val key: String?, val version: Long) {
    fun answer() = LaneAnswer(lane, product, goal, version)
}

private class GoalRecord(history: List<StoredChange>) {
    private val opened = mutableListOf<ChangedLane>()
    private val closed = mutableSetOf<String>()
    val created = mutableMapOf<String, String>()
    val completed = mutableSetOf<String>()
    val version: Long = history.lastOrNull()?.version ?: 0

    init {
        history.forEach { change ->
            val body = change.body
            when (change.kind) {
                "lane-opened" -> opened.add(ChangedLane(body["lane"] as String, body["product"] as String, body["goal"] as String, body["key"] as String?, change.version))
                "lane-closed" -> closed.add(body["lane"] as String)
                "goal-created" -> created.put(body["goal"] as String, body["product"] as String)
                "goal-completed" -> completed.add(body["goal"] as String)
            }
        }
    }

    fun openLane(lane: String): ChangedLane? = if (lane in closed) null else opened.lastOrNull { it.lane == lane }

    fun withKey(key: String): ChangedLane? = opened.firstOrNull { it.key == key }
}

@RestController
class ChangeGoalController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val changes: ChangeLog,
    private val writes: LaneWrites,
) {
    @PutMapping(PATH)
    fun changeGoal(
        @PathVariable lane: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(OpenLaneController.IDEMPOTENCY_KEY, required = false) key: String?,
        @RequestParam("version", required = false) version: Long?,
        @RequestBody(required = false) body: Map<String, Any?>?,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, OpenLaneController.OPEN_LANE_SCOPE)
        if (verdict is GateVerdict.Refused) return refuse(verdict.status, verdict.error)
        val caller = (verdict as GateVerdict.Admitted).identity
        if (key.isNullOrBlank() || key.length > MAX_KEY_LENGTH) return refuse(HttpStatus.BAD_REQUEST, noKey())
        val goal = (body?.get("goal") as? String)?.takeIf { it.isNotBlank() } ?: return refuse(HttpStatus.BAD_REQUEST, noGoal())
        if (version == null) return refuse(HttpStatus.BAD_REQUEST, badVersion())
        return try {
            changeGoalOf(lane, goal, key, version, caller)
        } catch (unavailable: ChangeLogUnavailable) {
            refuse(HttpStatus.SERVICE_UNAVAILABLE, unavailable.error)
        }
    }

    private fun changeGoalOf(lane: String, goal: String, key: String, version: Long, caller: String): ResponseEntity<*> {
        val history = GoalRecord(changes.read(Long.MAX_VALUE))
        history.withKey(key)?.let { earlier ->
            return if (earlier.lane == lane && earlier.goal == goal) ResponseEntity.ok(earlier.answer())
            else refuse(HttpStatus.CONFLICT, keyReused(key))
        }
        if (version != history.version) return refuse(HttpStatus.CONFLICT, staleVersion(version, history.version))
        val open = history.openLane(lane) ?: return refuse(HttpStatus.NOT_FOUND, laneUnknown(lane))
        if (open.goal !in history.completed) return refuse(HttpStatus.CONFLICT, goalLocked(lane, open))
        val owner = history.created[goal] ?: return refuse(HttpStatus.UNPROCESSABLE_CONTENT, goalUnknown(goal))
        if (owner != open.product) return refuse(HttpStatus.UNPROCESSABLE_CONTENT, goalOtherProduct(goal, owner, open.product))
        if (goal in history.completed) return refuse(HttpStatus.CONFLICT, goalComplete(goal))
        val fields = linkedMapOf<String, Any?>("lane" to lane, "product" to open.product, "goal" to goal, "key" to key)
        return when (val written = writes.append(key, fields, caller, version)) {
            is KeyedAppend.Stored -> ResponseEntity.ok(answerOf(written.change))
            is KeyedAppend.Replayed -> ResponseEntity.ok(answerOf(written.change))
            is KeyedAppend.Refused -> refuse(HttpStatus.CONFLICT, if (written.error.code == "key-reused") keyReused(key) else versionStale())
        }
    }

    private fun answerOf(change: StoredChange) = LaneAnswer(change.body["lane"] as String, change.body["product"] as String, change.body["goal"] as String, change.version)

    private fun refuse(status: HttpStatus, error: ErrorBody) = ResponseEntity.status(status).body(error)

    private fun noKey() = ErrorBody("bad-request", "The call has no Idempotency-Key header, or its value is longer than $MAX_KEY_LENGTH characters. Lanes changed no goal.", "Send the header Idempotency-Key with a new key of 1 to $MAX_KEY_LENGTH characters for each new change.")

    private fun noGoal() = ErrorBody("missing-field", "The call has no `goal`. Send a JSON object with the field `goal`, and Lanes changed no goal.", "Send the call again with a JSON body such as `{\"goal\":\"goal-2\"}`.")

    private fun laneUnknown(lane: String) = ErrorBody("lane-unknown", "The lane `$lane` is not open, so Lanes changed no goal.", "Read GET /wayfinder/lanes?product=<slug> to see the open lanes, then send the call again with a lane from that list.")

    private fun goalLocked(lane: String, open: ChangedLane) = ErrorBody("goal-locked", "The lane `$lane` holds the goal `${open.goal}`, which is not complete, so Lanes changed no goal. A lane locks its goal until the goal is complete.", "Choose one. Either complete the goal `${open.goal}`, then send the call again. Lanes cannot yet complete a goal, so this step waits for the slice that adds goal completion. Or ask the owner for another lane for the product `${open.product}`. Lanes cannot yet open a second lane for a product, so this step waits for the slice that lets only the owner open another lane.")

    private fun goalUnknown(goal: String) = ErrorBody("goal-unknown", "The goal `$goal` is not in the change log, so Lanes changed no goal.", "Send the call again with a goal that a goal-created change holds.")

    private fun goalOtherProduct(goal: String, owner: String, product: String) = ErrorBody("goal-other-product", "The goal `$goal` belongs to product `$owner`, not to `$product`, so Lanes changed no goal.", "Send the call with a goal that belongs to `$product`.")

    private fun goalComplete(goal: String) = ErrorBody("goal-complete", "The goal `$goal` is complete, so Lanes changed no goal to it.", "Choose a goal that is not complete, then send the call again.")

    private fun keyReused(key: String) = ErrorBody("key-reused", "The Idempotency-Key `$key` was already used for another change. Lanes changed no goal.", "Send a new Idempotency-Key for a new change, or the same lane and goal as the first call.")

    private fun versionStale() = ErrorBody("version-stale", "Another change was stored while Lanes changed this goal, so Lanes changed no goal. The Idempotency-Key is still free.", "Send the call again with the same Idempotency-Key, lane and goal.")

    private fun staleVersion(asked: Long, current: Long) = ErrorBody("version-stale", "The call starts from version $asked, but the log is at version $current, so Lanes changed no goal.", "Read GET /wayfinder, then send the call again with the version it gives. The same Idempotency-Key can be used, because nothing was stored.")

    private fun badVersion() = ErrorBody("bad-request", "The call has no version, so Lanes changed no goal. Send the query parameter version with the version that GET /wayfinder gives.", "Read GET /wayfinder, then send the call again with ?version=<that version>.")

    companion object {
        const val PATH = "/wayfinder/lanes/{lane}/goal"
        private const val MAX_KEY_LENGTH = 64
    }
}
