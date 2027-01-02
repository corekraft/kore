package dev.kore.lanes.wayfinder.goals

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.lane_records.LaneRecordsDatabase
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.InMemoryChangeLog
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.NoDatabaseChangeLog
import dev.kore.lanes.wayfinder.PostgresChangeLog
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Collections
import java.util.concurrent.CountDownLatch
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class CreateGoalTest {
    private val clock = Clock.fixed(Instant.parse("2027-01-02T10:00:00Z"), ZoneOffset.UTC)
    private val changes = InMemoryChangeLog(clock)
    private val keyed = ReplayingGoalAppend(changes)
    private val create = CreateGoal(keyed)
    private val list = ListGoals(changes)
    private val gate = mock(BearerGate::class.java)

    @Test
    fun `shows a new goal in the list of its product`() {
        val answer = create.create(request(product = "kore"), caller = "owner")

        assertThat(list.of("kore").goals.map { it.goal }).containsExactly((answer as CreateGoalAnswer.Created).goal)
    }

    @Test
    fun `leaves a goal of another product out of the list`() {
        create.create(request(product = "other"), caller = "owner")

        assertThat(list.of("kore").goals).isEmpty()
    }

    @Test
    fun `gives the goal and the version of the new change`() {
        val answer = create.create(request(product = "kore"), caller = "owner") as CreateGoalAnswer.Created

        assertThat(answer.goal).isNotBlank()
        assertThat(answer.version).isEqualTo(1L)
    }

    @Test
    fun `refuses a create with no database with the code not-enabled`() {
        val refusal = CreateGoal(null).create(request(product = "kore"), caller = "owner") as CreateGoalAnswer.Refused

        assertThat(refusal.status).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(refusal.error.code).isEqualTo("not-enabled")
        assertThat(refusal.error.message).contains("spring.datasource.url")
    }

    @Test
    fun `refuses a body with no title and names the field title`() {
        val body = """{"product":"kore","capability":"lanes/wayfinder","version":0}"""

        assertThatThrownBy { parseCreateGoal(key = "key-1", body = body) }
            .isInstanceOfSatisfying(GoalRefused::class.java) { assertThat(it.error.message).contains("`title`") }
    }

    @Test
    fun `refuses a create with no Idempotency-Key header`() {
        assertThatThrownBy { parseCreateGoal(key = null, body = BODY) }
            .isInstanceOfSatisfying(GoalRefused::class.java) { assertThat(it.error.message).contains("Idempotency-Key") }
    }

    @Test
    fun `refuses an Idempotency-Key longer than 64 characters`() {
        assertThatThrownBy { parseCreateGoal(key = "k".repeat(65), body = BODY) }
            .isInstanceOfSatisfying(GoalRefused::class.java) { assertThat(it.error.message).contains("64 characters") }
    }

    @Test
    fun `answers 404 and stores nothing while the lanes-wayfinder flag is off`() {
        val response = controller(flagOn = false).createGoal("Bearer token", KEY, BODY)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
        assertThat(changes.lastVersion()).isEqualTo(0L)
    }

    @Test
    fun `answers 403 and stores nothing when the token lacks accept-work`() {
        given(gate.check("Bearer token", "accept-work")).willReturn(
            GateVerdict.Refused(HttpStatus.FORBIDDEN, ErrorBody("forbidden", "m", "n")),
        )

        val response = controller().createGoal("Bearer token", KEY, BODY)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(changes.lastVersion()).isEqualTo(0L)
    }

    @Test
    fun `gives the same goal and stores one change when the same key is sent twice`() {
        given(gate.check("Bearer token", "accept-work")).willReturn(GateVerdict.Admitted("owner"))

        val first = controller().createGoal("Bearer token", KEY, BODY).body
        val second = controller().createGoal("Bearer token", KEY, BODY).body

        assertThat(second).isEqualTo(first)
        assertThat(changes.lastVersion()).isEqualTo(1L)
    }

    @Test
    fun `answers 409 and stores nothing when the version is stale`() {
        given(gate.check("Bearer token", "accept-work")).willReturn(GateVerdict.Admitted("owner"))
        controller().createGoal("Bearer token", "key-first", BODY)

        val response = controller().createGoal("Bearer token", "key-second", BODY)

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("version-stale")
        assertThat(changes.lastVersion()).isEqualTo(1L)
    }

    @Test
    fun `answers 404 on the list and asks no gate while the flag is off`() {
        val response = controller(flagOn = false).listGoals("Bearer token", "kore")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 403 on the list when the token lacks read`() {
        given(gate.check("Bearer token", "read")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, ErrorBody("forbidden", "m", "n")))

        assertThat(controller().listGoals("Bearer token", "kore").statusCode).isEqualTo(HttpStatus.FORBIDDEN)
    }

    @Test
    fun `answers 400 on the list when product is missing`() {
        given(gate.check("Bearer token", "read")).willReturn(GateVerdict.Admitted("owner"))

        assertThat(controller().listGoals("Bearer token", null).statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
    }

    @Test
    fun `answers 503 on the list when no database is set`() {
        given(gate.check("Bearer token", "read")).willReturn(GateVerdict.Admitted("owner"))
        val unset = GoalsController(gate, { true }, CreateGoal(null), ListGoals(NoDatabaseChangeLog()))

        assertThat(unset.listGoals("Bearer token", "kore").statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
    }

    @Test
    fun `answers 400 and stores nothing when a create is refused`() {
        given(gate.check("Bearer token", "accept-work")).willReturn(GateVerdict.Admitted("owner"))

        assertThat(controller().createGoal("Bearer token", KEY, """{"product":"kore"}""").statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat(changes.lastVersion()).isEqualTo(0L)
    }

    @Test
    fun `refuses a second goal with a title that another goal of the product has`() {
        changes.append(GOAL_CREATED, mapOf("goal" to "goal-1", "product" to "kore", "title" to "Ship it", "capability" to "c"), "owner")

        val refusal = GoalTitles.takenBy(changes.read(changes.lastVersion()), mapOf("goal" to "goal-2", "product" to "kore", "title" to "Ship it"))

        assertThat(refusal?.code).isEqualTo("goal-title-taken")
    }

    @Test
    fun `allows the same title in another product, and the first goal again`() {
        changes.append(GOAL_CREATED, mapOf("goal" to "goal-1", "product" to "kore", "title" to "Ship it", "capability" to "c"), "owner")
        val all = changes.read(changes.lastVersion())

        assertThat(GoalTitles.takenBy(all, mapOf("goal" to "goal-2", "product" to "other", "title" to "Ship it"))).isNull()
        assertThat(GoalTitles.takenBy(all, mapOf("goal" to "goal-1", "product" to "kore", "title" to "Ship it"))).isNull()
    }

    private fun controller(flagOn: Boolean = true) =
        GoalsController(gate, { flagName -> flagOn && flagName == "lanes-wayfinder" }, CreateGoal(keyed), ListGoals(changes))

    private fun request(product: String) =
        CreateGoalRequest(key = "key-$product", product = product, title = "Ship it", capability = "lanes/wayfinder", version = 0L)

    private companion object {
        const val KEY = "key-create"
        const val BODY = """{"product":"kore","title":"Ship it","capability":"lanes/wayfinder","version":0}"""
    }
}

class CreateGoalTitleRaceTest {
    @Test
    fun `refuses the second of two calls at the same time that name one title and stores one goal`() {
        val database = LaneRecordsDatabase.migratedJdbc()
        val create = CreateGoal(keyedGoalAppendOf(database))
        val start = CountDownLatch(1)
        val answers = Collections.synchronizedList(mutableListOf<CreateGoalAnswer>())
        val callers =
            listOf("key-a", "key-b").map { key ->
                Thread {
                    start.await()
                    answers.add(create.create(CreateGoalRequest(key, "kore", "Ship it", "lanes/wayfinder", 0L), "owner"))
                }
            }
        callers.forEach { it.start() }
        start.countDown()
        callers.forEach { it.join() }

        assertThat(answers.filterIsInstance<CreateGoalAnswer.Created>()).hasSize(1)
        val refused = answers.filterIsInstance<CreateGoalAnswer.Refused>().single()
        assertThat(refused.status).isEqualTo(HttpStatus.CONFLICT)
        assertThat(refused.error.code).isEqualTo("goal-title-taken")
        val stored = ListGoals(PostgresChangeLog(database, Clock.systemUTC())).of("kore").goals
        assertThat(stored).hasSize(1)
    }
}

class ReplayingGoalAppend(private val changes: InMemoryChangeLog) : KeyedGoalAppend {
    private val versionByKey = mutableMapOf<String, Long>()
    private val bodyByKey = mutableMapOf<String, Map<String, Any?>>()

    override fun append(key: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend {
        val known = versionByKey[key]
        if (known != null) {
            return if (bodyByKey[key] == body) {
                KeyedAppend.Replayed(changes.read(known).last())
            } else {
                KeyedAppend.Refused(ErrorBody("key-reused", "The key was used for another goal.", "Send the goal with a new key."))
            }
        }
        if (expectedVersion != changes.lastVersion()) {
            return KeyedAppend.Refused(ErrorBody("version-stale", "The version is not the current one.", "Read the version, then send again."))
        }
        val stored = changes.append(GOAL_CREATED, body, caller)
        versionByKey[key] = stored.version
        bodyByKey[key] = body
        return KeyedAppend.Stored(stored)
    }
}
