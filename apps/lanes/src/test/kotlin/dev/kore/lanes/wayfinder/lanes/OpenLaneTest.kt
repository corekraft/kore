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

class OpenLaneTest {
    private val gate = mock(BearerGate::class.java)
    private val changes = InMemoryChangeLog(Clock.systemUTC())
    private val body = mapOf<String, Any?>("product" to "alpha", "goal" to "goal-1")

    init {
        goalCreated("goal-1")
        goalCreated("goal-2")
    }

    private fun goalCreated(goal: String) {
        changes.append("goal-created", mapOf("goal" to goal, "product" to "alpha", "title" to "t", "capability" to "c"), "caller")
    }

    private fun lanesStored() = changes.read(Long.MAX_VALUE).count { it.kind == "lane-opened" }

    private fun versionCheckedWrites(beforeWrite: () -> Unit = {}) = LaneWrites { _, body, caller, expectedVersion ->
        beforeWrite()
        if (changes.lastVersion() != expectedVersion) KeyedAppend.Refused(ErrorBody("version-stale", "stale", "next"))
        else KeyedAppend.Stored(changes.append("lane-opened", body, caller))
    }

    private fun controller(
        flags: (String) -> Boolean = { it == "lanes-wayfinder" },
        log: ChangeLog = changes,
        writes: LaneWrites = versionCheckedWrites(),
    ) = OpenLaneController(gate, flags, log, writes)

    private fun admit(scope: String) = given(gate.check("Bearer token", scope)).willReturn(GateVerdict.Admitted("caller"))

    private fun open(body: Map<String, Any?>? = this.body, key: String? = "key-1") = controller().open("Bearer token", key, body)

    @Test
    fun `shows the lane with its locked goal after the lane opens`() {
        admit("order-queue")
        admit("read")

        val opened = open()
        val lane = opened.body as LaneAnswer

        assertThat(opened.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(lane.product).isEqualTo("alpha")
        assertThat(lane.goal).isEqualTo("goal-1")
        assertThat(lane.version).isEqualTo(3)
        assertThat(controller().lanes("Bearer token", "alpha").body).isEqualTo(listOf(lane))
    }

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off`() {
        val response = controller(flags = { false }).open("Bearer token", "key-1", body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 404 to a list while the lanes-wayfinder flag is off`() {
        assertThat(controller(flags = { false }).lanes("Bearer token", "alpha").statusCode).isEqualTo(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `answers 400 with the code bad-request to a list whose product is not a slug`() {
        admit("read")

        val response = controller().lanes("Bearer token", "Alpha One")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
    }

    @Test
    fun `answers 400 with the code missing-field and names the goal when the open has no goal`() {
        admit("order-queue")

        val response = open(mapOf("product" to "alpha"))

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("missing-field")
        assertThat((response.body as ErrorBody).message).contains("`goal`")
        assertThat(lanesStored()).isEqualTo(0)
    }

    @Test
    fun `refuses the opening with 403 and stores no lane when the token lacks order-queue`() {
        given(gate.check("Bearer token", "order-queue"))
            .willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, ErrorBody("forbidden", "no scope", "send a token with it")))

        val response = open()

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(lanesStored()).isEqualTo(0)
    }

    @Test
    fun `refuses a goal that the change log does not hold with the code goal-unknown`() {
        admit("order-queue")

        val response = open(mapOf("product" to "alpha", "goal" to "goal-9"))

        assertThat(response.statusCode).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat((response.body as ErrorBody).code).isEqualTo("goal-unknown")
        assertThat(lanesStored()).isEqualTo(0)
    }

    @Test
    fun `refuses a goal that belongs to another product with the code goal-other-product and names its product`() {
        admit("order-queue")

        val response = open(mapOf("product" to "beta", "goal" to "goal-1"), key = "key-2")

        assertThat(response.statusCode).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat((response.body as ErrorBody).code).isEqualTo("goal-other-product")
        assertThat((response.body as ErrorBody).message).contains("`alpha`")
        assertThat(lanesStored()).isEqualTo(0)
    }

    @Test
    fun `refuses a complete goal with the code goal-complete and stores no lane`() {
        admit("order-queue")
        changes.append("goal-completed", mapOf("goal" to "goal-1"), "caller")

        val response = open()

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("goal-complete")
        assertThat(lanesStored()).isEqualTo(0)
    }

    @Test
    fun `refuses a goal that another open lane of its product has with the code goal-has-lane`() {
        admit("order-queue")
        open()

        val response = open(key = "key-2")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("goal-has-lane")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `refuses a second open lane for a product with the code product-has-lane and names no owner`() {
        admit("order-queue")
        open()

        val response = open(mapOf("product" to "alpha", "goal" to "goal-2"), key = "key-2")
        val error = response.body as ErrorBody

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(error.code).isEqualTo("product-has-lane")
        assertThat(error.message + error.next).doesNotContain("owner")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `answers the same lane for the same Idempotency-Key and body and stores no second lane`() {
        admit("order-queue")
        val first = open()

        val again = open()

        assertThat(again.body).isEqualTo(first.body)
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `answers an old open with its first lane and stores no second lane after the lane closed`() {
        admit("order-queue")
        admit("read")
        val first = open().body as LaneAnswer
        changes.append("lane-closed", mapOf("lane" to first.lane), "caller")

        assertThat(open().body).isEqualTo(first)
        assertThat(lanesStored()).isEqualTo(1)
        assertThat(controller().lanes("Bearer token", "alpha").body as List<*>).isEmpty()
    }

    @Test
    fun `refuses a reused Idempotency-Key for another goal with the code key-reused`() {
        admit("order-queue")
        open()

        val response = open(mapOf("product" to "alpha", "goal" to "goal-2"), key = "key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("key-reused")
        assertThat(lanesStored()).isEqualTo(1)
    }

    @Test
    fun `refuses a write with no Idempotency-Key header and names the header`() {
        admit("order-queue")

        val response = open(key = null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).message).contains("Idempotency-Key")
    }

    @Test
    fun `refuses the open when another change lands first and stores no second lane`() {
        admit("order-queue")
        val racing = controller(writes = versionCheckedWrites(beforeWrite = { goalCreated("goal-3") }))

        val response = racing.open("Bearer token", "key-1", body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("version-stale")
        assertThat(lanesStored()).isEqualTo(0)
    }

    @Test
    fun `hides a closed lane and lets its goal open a new lane`() {
        admit("order-queue")
        admit("read")
        val lane = (open().body as LaneAnswer).lane
        changes.append("lane-closed", mapOf("lane" to lane), "caller")

        assertThat(controller().lanes("Bearer token", "alpha").body as List<*>).isEmpty()
        assertThat(open(key = "key-2").statusCode).isEqualTo(HttpStatus.OK)
    }

    @Test
    fun `answers 503 with the code not-enabled while no Lanes database is set`() {
        admit("order-queue")

        val response = controller(log = NoDatabaseChangeLog()).open("Bearer token", "key-1", body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat((response.body as ErrorBody).code).isEqualTo("not-enabled")
    }
}
