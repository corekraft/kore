package dev.kore.lanes.wayfinder.lanes

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.InMemoryChangeLog
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.NoDatabaseChangeLog
import java.time.Clock
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class ChangeGoalTest {
    private val gate = mock(BearerGate::class.java)
    private val changes = InMemoryChangeLog(Clock.systemUTC())
    private val body = mapOf<String, Any?>("goal" to "goal-2")

    init {
        goalCreated("goal-1", "alpha")
        goalCreated("goal-2", "alpha")
        goalCreated("goal-3", "alpha")
        goalCreated("goal-b", "beta")
        changes.append("lane-opened", mapOf("lane" to LANE, "product" to "alpha", "goal" to "goal-1", "key" to "key-0"), "caller")
    }

    private fun goalCreated(goal: String, product: String) {
        changes.append("goal-created", mapOf("goal" to goal, "product" to product, "title" to "t", "capability" to "c"), "caller")
    }

    private fun goalCompleted(goal: String) {
        changes.append("goal-completed", mapOf("goal" to goal), "caller")
    }

    private fun lanesStored() = changes.read(Long.MAX_VALUE).count { it.kind == "lane-opened" }

    private fun lastLaneOpened() = changes.read(Long.MAX_VALUE).last { it.kind == "lane-opened" }

    private fun versionCheckedWrites(beforeWrite: () -> Unit = {}) = LaneWrites { _, body, caller, expectedVersion ->
        beforeWrite()
        if (changes.lastVersion() != expectedVersion) KeyedAppend.Refused(ErrorBody("version-stale", "stale", "next"))
        else KeyedAppend.Stored(changes.append("lane-opened", body, caller))
    }

    private fun controller(
        flags: (String) -> Boolean = { it == "lanes-wayfinder" },
        log: ChangeLog = changes,
        writes: LaneWrites = versionCheckedWrites(),
    ) = ChangeGoalController(gate, flags, log, writes)

    private fun admit(scope: String = "open-lane") = given(gate.check("Bearer token", scope)).willReturn(GateVerdict.Admitted("caller"))

    private fun change(
        lane: String = LANE,
        body: Map<String, Any?>? = this.body,
        key: String? = "key-1",
        version: Long? = changes.lastVersion(),
        writes: LaneWrites = versionCheckedWrites(),
    ) = controller(writes = writes).changeGoal(lane, "Bearer token", key, version, body)

    private fun errorOf(response: Any?) = response as ErrorBody

    @Test
    fun `refuses a new goal while the lane's goal is open, with the code goal-locked`() {
        admit()

        val response = change()

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(errorOf(response.body).code).isEqualTo("goal-locked")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `names both choices in the next step of a goal-locked refusal`() {
        admit()

        val next = errorOf(change().body).next

        assertThat(next).contains("goal-1").contains("complete").contains("ask the owner")
        assertThat(next).contains("cannot yet complete a goal").contains("cannot yet open a second lane for a product")
    }

    @Test
    fun `stores a lane-opened for the same lane when the locked goal is complete`() {
        admit()
        goalCompleted("goal-1")

        val response = change()
        val answer = response.body as LaneAnswer

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(answer.lane).isEqualTo(LANE)
        assertThat(answer.product).isEqualTo("alpha")
        assertThat(answer.goal).isEqualTo("goal-2")
        assertThat(lastLaneOpened().body["lane"]).isEqualTo(LANE)
        assertThat(lanesStored()).isEqualTo(2)
    }

    @Test
    fun `answers 404 with the code lane-unknown to a lane that is not open, and stores no change`() {
        admit()

        val response = change(lane = "lane-9")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat(errorOf(response.body).code).isEqualTo("lane-unknown")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `refuses a goal that the change log does not hold with the code goal-unknown`() {
        admit()
        goalCompleted("goal-1")

        val response = change(body = mapOf("goal" to "goal-9"))

        assertThat(response.statusCode).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(errorOf(response.body).code).isEqualTo("goal-unknown")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `refuses a goal that belongs to another product with the code goal-other-product`() {
        admit()
        goalCompleted("goal-1")

        val response = change(body = mapOf("goal" to "goal-b"))

        assertThat(response.statusCode).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(errorOf(response.body).code).isEqualTo("goal-other-product")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `refuses a new goal that is already complete with the code goal-complete`() {
        admit()
        goalCompleted("goal-1")
        goalCompleted("goal-2")

        val response = change()

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(errorOf(response.body).code).isEqualTo("goal-complete")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `answers the same lane for a repeated Idempotency-Key and body and stores no second change`() {
        admit()
        goalCompleted("goal-1")
        val first = change().body as LaneAnswer

        assertThat(change().body).isEqualTo(first)
        assertThat(lanesStored()).isEqualTo(2)
    }

    @Test
    fun `refuses a reused Idempotency-Key for another goal with the code key-reused`() {
        admit()
        goalCompleted("goal-1")
        change()

        val response = change(body = mapOf("goal" to "goal-3"))

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(errorOf(response.body).code).isEqualTo("key-reused")
        assertThat(errorOf(response.body).message).contains("already used for another change")
        assertThat(lanesStored()).isEqualTo(2)
    }

    @Test
    fun `refuses a change with no Idempotency-Key and names the header`() {
        admit()

        val response = change(key = null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat(errorOf(response.body).message).contains("Idempotency-Key")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `refuses a change with no goal with the code missing-field and names the goal`() {
        admit()

        val response = change(body = mapOf("product" to "alpha"))

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat(errorOf(response.body).code).isEqualTo("missing-field")
        assertThat(errorOf(response.body).message).contains("`goal`")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `refuses the change with 403 and stores no change when the token lacks open-lane`() {
        given(gate.check("Bearer token", "open-lane"))
            .willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, ErrorBody("forbidden", "no scope", "send a token with it")))

        assertThat(change().statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off`() {
        val response = controller(flags = { false }).changeGoal(LANE, "Bearer token", "key-1", 0L, body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `refuses the change when another change lands first with the code version-stale and stores no change`() {
        admit()
        goalCompleted("goal-1")

        val response = change(writes = versionCheckedWrites(beforeWrite = { goalCreated("goal-4", "alpha") }))

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(errorOf(response.body).code).isEqualTo("version-stale")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `answers 503 with the code not-enabled while no Lanes database is set`() {
        admit()

        val response = controller(log = NoDatabaseChangeLog()).changeGoal(LANE, "Bearer token", "key-1", 0L, body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(errorOf(response.body).code).isEqualTo("not-enabled")
    }

    @Test
    fun `refuses a change with no version with the code bad-request, and names the version query parameter`() {
        admit()

        val response = change(version = null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat(errorOf(response.body).code).isEqualTo("bad-request")
        assertThat(errorOf(response.body).message).contains("version")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `refuses a change that starts from an old version with the code version-stale and stores no change`() {
        admit()
        goalCompleted("goal-1")

        val response = change(version = 0L)

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(errorOf(response.body).code).isEqualTo("version-stale")
        assertThat(errorOf(response.body).next).contains("GET /wayfinder")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `refuses a late change from a version before a newer goal was set, and stores no change`() {
        admit()
        goalCompleted("goal-1")
        val staleVersion = changes.lastVersion()
        change(version = staleVersion)
        goalCompleted("goal-2")

        val response = change(key = "key-late", body = mapOf("goal" to "goal-3"), version = staleVersion)

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(errorOf(response.body).code).isEqualTo("version-stale")
        assertThat(lanesStored()).isEqualTo(2)
    }

    @Test
    fun `answers the first answer for a repeated key even when the version it sends is old`() {
        admit()
        goalCompleted("goal-1")
        val first = change(version = changes.lastVersion()).body as LaneAnswer

        val replay = change(version = 0L)

        assertThat(replay.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(replay.body).isEqualTo(first)
        assertThat(lanesStored()).isEqualTo(2)
    }

    private companion object {
        const val LANE = "lane-1"
    }
}
