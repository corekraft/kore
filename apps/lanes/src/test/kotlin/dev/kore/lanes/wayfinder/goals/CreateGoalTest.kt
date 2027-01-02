package dev.kore.lanes.wayfinder.goals

import dev.kore.lanes.wayfinder.InMemoryChangeLog
import dev.kore.lanes.wayfinder.KeyedAppend
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus

class CreateGoalTest {
    private val clock = Clock.fixed(Instant.parse("2027-01-02T10:00:00Z"), ZoneOffset.UTC)
    private val changes = InMemoryChangeLog(clock)
    private val keyed = KeyedGoalAppend { _, body, caller, _ -> KeyedAppend.Stored(changes.append(GOAL_CREATED, body, caller)) }
    private val create = CreateGoal(keyed)
    private val list = ListGoals(changes)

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
        val body = """{"product":"kore","title":"Ship it","capability":"lanes/wayfinder","version":0}"""

        assertThatThrownBy { parseCreateGoal(key = null, body = body) }
            .isInstanceOfSatisfying(GoalRefused::class.java) { assertThat(it.error.message).contains("Idempotency-Key") }
    }

    private fun request(product: String) =
        CreateGoalRequest(key = "key-$product", product = product, title = "Ship it", capability = "lanes/wayfinder", version = 0L)
}
