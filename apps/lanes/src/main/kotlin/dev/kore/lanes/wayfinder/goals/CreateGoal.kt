package dev.kore.lanes.wayfinder.goals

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
import dev.kore.lanes.wayfinder.PostgresChangeLog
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
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

const val GOAL_CREATED = "goal-created"

data class CreateGoalRequest(
    val key: String,
    val product: String,
    val title: String,
    val capability: String,
    val version: Long,
)

class GoalRefused(val error: ErrorBody) : RuntimeException(error.message)

sealed interface CreateGoalAnswer {
    data class Created(val goal: String, val version: Long) : CreateGoalAnswer

    data class Refused(val status: HttpStatus, val error: ErrorBody) : CreateGoalAnswer
}

fun interface KeyedGoalAppend {
    fun append(key: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend
}

class CreateGoal(private val keyed: KeyedGoalAppend?) {
    fun create(request: CreateGoalRequest, caller: String): CreateGoalAnswer {
        val writer = keyed ?: return CreateGoalAnswer.Refused(HttpStatus.SERVICE_UNAVAILABLE, notEnabled())
        val goal = UUID.nameUUIDFromBytes(request.key.toByteArray()).toString()
        val body = mapOf("goal" to goal, "product" to request.product, "title" to request.title, "capability" to request.capability)
        return when (val answer = writer.append(request.key, body, caller, request.version)) {
            is KeyedAppend.Stored -> CreateGoalAnswer.Created(goal, answer.change.version)
            is KeyedAppend.Replayed -> CreateGoalAnswer.Created(goal, answer.change.version)
            is KeyedAppend.Refused -> CreateGoalAnswer.Refused(HttpStatus.CONFLICT, answer.error)
        }
    }

    private fun notEnabled() =
        ErrorBody(
            code = "not-enabled",
            message = "No Lanes database is set, so the Wayfinder change log has no storage and no goal was stored. Set spring.datasource.url to the Lanes database.",
            next = "Start Lanes with spring.datasource.url set to the Lanes database, then send the goal again.",
        )
}

data class GoalView(val goal: String, val title: String, val capability: String, val version: Long)

data class GoalList(val product: String, val version: Long, val goals: List<GoalView>)

@Component
class ListGoals(private val changes: ChangeLog) {
    fun of(product: String): GoalList {
        val version = changes.lastVersion()
        val goals =
            changes.read(version)
                .filter { it.kind == GOAL_CREATED && it.body["product"] == product }
                .map { GoalView(it.body.getValue("goal").toString(), it.body.getValue("title").toString(), it.body.getValue("capability").toString(), it.version) }
        return GoalList(product, version, goals)
    }
}

private const val MAX_KEY_CHARACTERS = 64

private val json = JsonMapper.builder().build()

fun parseCreateGoal(key: String?, body: String?): CreateGoalRequest {
    if (key.isNullOrEmpty()) {
        refuse(
            "bad-request",
            "The call has no Idempotency-Key header. Send the header Idempotency-Key with a new key of 1 to 64 characters for each new goal.",
            "Send the request again with an Idempotency-Key header, and the same key on each retry of the same goal.",
        )
    }
    if (key.length > MAX_KEY_CHARACTERS) {
        refuse(
            "bad-request",
            "The Idempotency-Key is longer than $MAX_KEY_CHARACTERS characters. Send a key of 1 to $MAX_KEY_CHARACTERS characters.",
            "Send the request again with a shorter Idempotency-Key of 1 to $MAX_KEY_CHARACTERS characters.",
        )
    }
    val node = objectOf(body)
    return CreateGoalRequest(
        key = key,
        product = textOf(node, "product"),
        title = textOf(node, "title"),
        capability = textOf(node, "capability"),
        version = versionOf(node),
    )
}

private fun objectOf(body: String?): JsonNode {
    if (body.isNullOrBlank()) {
        refuse(
            "bad-request",
            "The call has no body. Send a JSON object with the fields product, title, capability and version.",
            "Send the request again with a JSON body that holds the fields product, title, capability and version.",
        )
    }
    val node =
        try {
            json.readTree(body)
        } catch (failure: JacksonException) {
            refuse(
                "bad-request",
                "The body is not valid JSON. Send a JSON object with the fields product, title, capability and version.",
                "Send the request again with a JSON body that holds the fields product, title, capability and version.",
            )
        }
    if (!node.isObject) {
        refuse(
            "bad-request",
            "The body is not a JSON object. Send an object with the fields product, title, capability and version.",
            "Send the request again with a JSON object that holds the fields product, title, capability and version.",
        )
    }
    return node
}

private fun textOf(node: JsonNode, field: String): String {
    val value = node.get(field)
    if (value == null || !value.isString || value.asString().isBlank()) {
        refuse(
            "bad-request",
            "The body has no `$field`. Send the field `$field` as a text that is not empty.",
            "Send the request again with a JSON body that holds the fields product, title, capability and version.",
        )
    }
    return value.asString()
}

private fun versionOf(node: JsonNode): Long {
    val value = node.get("version")
    if (value == null || !value.isIntegralNumber || !value.canConvertToLong() || value.asLong() < 0) {
        refuse(
            "bad-request",
            "The version is missing or is not a whole number of zero or more. Send the field version as a JSON integer, the version of the change log that this goal starts from.",
            "Read GET /wayfinder/goals?product=<product>, then send the goal again with the current version in the field version.",
        )
    }
    return value.asLong()
}

private fun refuse(code: String, message: String, next: String): Nothing = throw GoalRefused(ErrorBody(code, message, next))

@RestController
class GoalsController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val create: CreateGoal,
    private val list: ListGoals,
) {
    @PostMapping(PATH)
    fun createGoal(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) key: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val admitted =
            when (val verdict = gate.check(authorization, ACCEPT_WORK_SCOPE)) {
                is GateVerdict.Refused -> return ResponseEntity.status(verdict.status).body(verdict.error)
                is GateVerdict.Admitted -> verdict
            }
        val request =
            try {
                parseCreateGoal(key, body)
            } catch (refusal: GoalRefused) {
                return ResponseEntity.badRequest().body(refusal.error)
            }
        return when (val answer = create.create(request, admitted.identity)) {
            is CreateGoalAnswer.Created -> ResponseEntity.ok(GoalCreated(goal = answer.goal, version = answer.version))
            is CreateGoalAnswer.Refused -> ResponseEntity.status(answer.status).body(answer.error)
        }
    }

    @GetMapping(PATH)
    fun listGoals(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestParam(required = false) product: String?,
    ): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, WayfinderController.READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        if (product.isNullOrBlank()) {
            return ResponseEntity.badRequest().body(
                ErrorBody(
                    code = "bad-request",
                    message = "The call has no product. Send the query parameter `product`, such as /wayfinder/goals?product=kore.",
                    next = "Send the request again with ?product=<product>.",
                ),
            )
        }
        return try {
            ResponseEntity.ok(list.of(product))
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }
    }

    companion object {
        const val PATH = "/wayfinder/goals"
        const val ACCEPT_WORK_SCOPE = "accept-work"
    }
}

data class GoalCreated(val goal: String, val version: Long)

@Configuration(proxyBeanMethods = false)
class GoalsConfiguration {
    @Bean
    fun createGoal(jdbc: ObjectProvider<JdbcTemplate>): CreateGoal {
        val database = jdbc.getIfAvailable()?.takeIf { it.dataSource != null } ?: return CreateGoal(null)
        return CreateGoal(keyedGoalAppendOf(database))
    }
}

object GoalTitles {
    fun takenBy(changes: List<StoredChange>, body: Map<String, Any?>): ErrorBody? {
        val other =
            changes.firstOrNull {
                it.kind == GOAL_CREATED && it.body["product"] == body["product"] && it.body["title"] == body["title"] && it.body["goal"] != body["goal"]
            } ?: return null
        return ErrorBody(
            code = "goal-title-taken",
            message = "The product `${body["product"]}` already has a goal named `${other.body["title"]}`. Two goals of one product need different titles, so nothing was stored.",
            next = "Send the goal again with another title and a new Idempotency-Key.",
        )
    }
}

private const val LOCK_CHANGE_LOG = "LOCK TABLE wayfinder_changes IN EXCLUSIVE MODE"

fun keyedGoalAppendOf(database: JdbcTemplate): KeyedGoalAppend {
    val keys = ChangeKeys(database, Clock.systemUTC())
    val changes = PostgresChangeLog(database, Clock.systemUTC())
    val transactions = TransactionTemplate(DataSourceTransactionManager(database.dataSource!!))
    return KeyedGoalAppend { key, body, caller, expectedVersion ->
        transactions.execute<KeyedAppend> {
            database.execute(LOCK_CHANGE_LOG)
            GoalTitles.takenBy(changes.read(changes.lastVersion()), body)?.let { KeyedAppend.Refused(it) }
                ?: keys.append(key, GOAL_CREATED, body, caller, expectedVersion)
        }!!
    }
}
