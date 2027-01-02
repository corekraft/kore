package dev.kore.lanes.wayfinder.lanes

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeKeys
import dev.kore.lanes.wayfinder.ChangeKinds
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.ChangeLogUnavailable
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.StoredChange
import dev.kore.lanes.wayfinder.WayfinderController
import java.time.Clock
import java.util.UUID
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

private const val GOAL_CREATED = "goal-created"
private const val GOAL_COMPLETED = "goal-completed"
private const val LANE_OPENED = "lane-opened"
private const val LANE_CLOSED = "lane-closed"

data class LaneAnswer(val lane: String, val product: String, val goal: String, val version: Long)

interface LaneWrites {
    fun append(key: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend
}

class ChangeKeyWrites(private val keys: ChangeKeys) : LaneWrites {
    override fun append(key: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend =
        keys.append(key, LANE_OPENED, body, caller, expectedVersion)
}

class NoDatabaseLaneWrites : LaneWrites {
    override fun append(key: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend =
        throw ChangeLogUnavailable(
            ErrorBody(
                "not-enabled",
                "No Lanes database is set, so Lanes cannot store the lane. Set spring.datasource.url to the Lanes database.",
                "Start Lanes with spring.datasource.url set to the Lanes database, then call the route again.",
            ),
        )
}

@Configuration(proxyBeanMethods = false)
class OpenLaneConfiguration {
    @Bean
    fun laneWrites(jdbc: ObjectProvider<JdbcTemplate>): LaneWrites {
        val template = jdbc.getIfAvailable()?.takeIf { it.dataSource != null } ?: return NoDatabaseLaneWrites()
        return ChangeKeyWrites(ChangeKeys(template, Clock.systemUTC()))
    }
}

private data class OpenedLane(val lane: String, val product: String, val goal: String, val key: String?, val version: Long) {
    fun answer() = LaneAnswer(lane, product, goal, version)
}

private class LaneHistory(history: List<StoredChange>) {
    private val opened = mutableListOf<OpenedLane>()
    private val closed = mutableSetOf<String>()
    val created = mutableSetOf<String>()
    val completed = mutableSetOf<String>()
    val version: Long = history.lastOrNull()?.version ?: 0

    init {
        history.forEach { change ->
            when (change.kind) {
                LANE_OPENED ->
                    opened.add(
                        OpenedLane(
                            lane = change.body["lane"] as String,
                            product = change.body["product"] as String,
                            goal = change.body["goal"] as String,
                            key = change.body["key"] as String?,
                            version = change.version,
                        ),
                    )
                LANE_CLOSED -> closed.add(change.body["lane"] as String)
                GOAL_CREATED -> created.add(change.body["goal"] as String)
                GOAL_COMPLETED -> completed.add(change.body["goal"] as String)
            }
        }
    }

    fun open(): List<OpenedLane> = opened.filter { it.lane !in closed }

    fun withKey(key: String): OpenedLane? = opened.firstOrNull { it.key == key }
}

@RestController
class OpenLaneController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val changes: ChangeLog,
    private val writes: LaneWrites,
) {
    @PostMapping(PATH)
    fun open(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(IDEMPOTENCY_KEY, required = false) key: String?,
        @RequestBody(required = false) body: Map<String, Any?>?,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, ORDER_QUEUE_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val caller = (verdict as GateVerdict.Admitted).identity
        if (key.isNullOrBlank() || key.length > MAX_KEY_LENGTH) return ResponseEntity.badRequest().body(noKey())
        val request = body.orEmpty()
        val lane = UUID.randomUUID().toString()
        val sent = mapOf("lane" to lane, "product" to request["product"], "goal" to request["goal"], "key" to key)
        ChangeKinds.refusalOf(LANE_OPENED, sent)?.let { return ResponseEntity.badRequest().body(it) }
        val product = request.getValue("product").toString()
        val goal = request.getValue("goal").toString()
        if (!SLUG.matches(product)) return ResponseEntity.badRequest().body(badProduct(product))
        val fields = linkedMapOf<String, Any?>("lane" to lane, "product" to product, "goal" to goal, "key" to key)
        return try {
            answerOpen(LaneHistory(changes.read(Long.MAX_VALUE)), product, goal, key, caller, fields)
        } catch (unavailable: ChangeLogUnavailable) {
            unavailable(unavailable)
        }
    }

    private fun answerOpen(
        history: LaneHistory,
        product: String,
        goal: String,
        key: String,
        caller: String,
        fields: Map<String, Any?>,
    ): ResponseEntity<*> {
        history.withKey(key)?.let { earlier ->
            return if (earlier.product == product && earlier.goal == goal) {
                ResponseEntity.ok(earlier.answer())
            } else {
                ResponseEntity.status(HttpStatus.CONFLICT).body(keyReused(key))
            }
        }
        if (goal !in history.created) return ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT).body(goalUnknown(goal))
        if (goal in history.completed) return ResponseEntity.status(HttpStatus.CONFLICT).body(goalComplete(goal))
        history.open().firstOrNull { it.goal == goal }?.let {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(goalHasLane(goal, it.lane))
        }
        history.open().firstOrNull { it.product == product }?.let {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(productHasLane(product, it.lane))
        }
        return when (val written = writes.append(key, fields, caller, history.version)) {
            is KeyedAppend.Stored -> ResponseEntity.ok(answerOf(written.change))
            is KeyedAppend.Replayed -> ResponseEntity.ok(answerOf(written.change))
            is KeyedAppend.Refused ->
                ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(if (written.error.code == "key-reused") keyReused(key) else versionStale())
        }
    }

    private fun answerOf(change: StoredChange) =
        LaneAnswer(
            lane = change.body["lane"] as String,
            product = change.body["product"] as String,
            goal = change.body["goal"] as String,
            version = change.version,
        )

    @GetMapping(PATH)
    fun lanes(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestParam(required = false) product: String?,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, WayfinderController.READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        if (product == null || !SLUG.matches(product)) return ResponseEntity.badRequest().body(badProduct(product))
        return try {
            val open = LaneHistory(changes.read(Long.MAX_VALUE)).open()
            ResponseEntity.ok(open.filter { it.product == product }.map { it.answer() })
        } catch (unavailable: ChangeLogUnavailable) {
            unavailable(unavailable)
        }
    }

    private fun unavailable(refusal: ChangeLogUnavailable) =
        ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(refusal.error)

    private fun noKey() = ErrorBody(
        "bad-request",
        "The call has no Idempotency-Key header, or its value is longer than $MAX_KEY_LENGTH characters. Lanes opened no lane.",
        "Send the header Idempotency-Key with a new key of 1 to $MAX_KEY_LENGTH characters for each new lane.",
    )

    private fun badProduct(product: String?) = ErrorBody(
        code = "bad-request",
        message = if (product == null) {
            "The call names no product, so Lanes opened or listed no lane. Each lane belongs to one product."
        } else {
            "The product `$product` is not a slug. A slug holds lower-case letters, digits and hyphens, such as alpha."
        },
        next = "Send the product as a slug of lower-case letters, digits and hyphens, for example `$PATH?product=alpha`.",
    )

    private fun keyReused(key: String) = ErrorBody(
        "key-reused",
        "The Idempotency-Key `$key` was already used to open a lane for another product or goal. Lanes opened no lane.",
        "Send a new Idempotency-Key for a new lane, or the same product and goal as the first call.",
    )

    private fun goalUnknown(goal: String) = ErrorBody(
        code = "goal-unknown",
        message = "The goal `$goal` is not in the change log, so Lanes opened no lane for it. A lane opens only for a goal that a goal-created change holds.",
        next = "Send the call with a goal that the change log holds, then send it again with a new Idempotency-Key.",
    )

    private fun goalComplete(goal: String) =
        ErrorBody("goal-complete", "The goal `$goal` is complete, so Lanes opened no lane for it.", "Choose a goal that is not complete, then send the call again.")

    private fun goalHasLane(goal: String, lane: String) = ErrorBody(
        code = "goal-has-lane",
        message = "The goal `$goal` already has the open lane `$lane`, so Lanes opened no lane.",
        next = "Wait until the lane `$lane` is closed, or choose another goal, then send the call again with a new Idempotency-Key.",
    )

    private fun productHasLane(product: String, lane: String) = ErrorBody(
        code = "product-has-lane",
        message = "The product `$product` already has the open lane `$lane`. A product has one lane by default, and only the owner can open another.",
        next = "Read GET $PATH?product=$product, then use the open lane `$lane`, or ask the owner to open another lane for `$product`.",
    )

    private fun versionStale() = ErrorBody(
        "version-stale",
        "Another change was stored while Lanes opened this lane, so Lanes opened no lane. The Idempotency-Key is still free.",
        "Send the call again with the same Idempotency-Key, product and goal.",
    )

    companion object {
        const val PATH = "/wayfinder/lanes"
        const val IDEMPOTENCY_KEY = "Idempotency-Key"
        const val ORDER_QUEUE_SCOPE = "order-queue"
        private const val MAX_KEY_LENGTH = 64
        private val SLUG = Regex("[a-z0-9]+(-[a-z0-9]+)*")
    }
}
