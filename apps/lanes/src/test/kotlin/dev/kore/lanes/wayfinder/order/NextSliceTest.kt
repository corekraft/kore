package dev.kore.lanes.wayfinder.order

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.InMemoryChangeLog
import dev.kore.lanes.wayfinder.NoDatabaseChangeLog
import java.time.Clock
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus
class NextSliceTest {
    private val changes = InMemoryChangeLog(Clock.systemUTC())
    private val nextSlice = NextSlice(changes, listOf(LowestIssueFirst(), UnblocksRule()))
    private val gate = mock(BearerGate::class.java)

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off`() {
        val controller = controller(flagOn = false, log = changes)

        val response = controller.next(GOAL, "Bearer any-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 200 with the slice and the version when the gate admits the read`() {
        accept("1")
        accept("2")
        given(gate.check(null, "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = controller(flagOn = true, log = changes).next(GOAL, null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(
            NextSliceAnswer(
                slice = "1",
                reason = "No open slice blocks it, and it has the lowest number among the free slices that unblock the most work.",
                version = 2L,
            ),
        )
    }

    @Test
    fun `answers 404 with the code no-open-slice when the goal has no free slice`() {
        accept("1")
        finish("1")
        given(gate.check(null, "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = controller(flagOn = true, log = changes).next(GOAL, null)

        val error = response.body as ErrorBody
        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat(error.code).isEqualTo("no-open-slice")
        assertThat(error.message).contains(GOAL)
    }

    @Test
    fun `answers 409 with the code unreadable-change and names the version when a change cannot be read`() {
        append("slice-started", mapOf("slice" to listOf("1")))
        given(gate.check(null, "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = controller(flagOn = true, log = changes).next(GOAL, null)

        val error = response.body as ErrorBody
        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(error.code).isEqualTo("unreadable-change")
        assertThat(error.message).contains("version 1")
        assertThat(error.next).contains("wayfinder_changes").contains("slice")
    }

    @Test
    fun `answers 503 with the code not-enabled when no database is set`() {
        given(gate.check(null, "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = controller(flagOn = true, log = NoDatabaseChangeLog()).next(GOAL, null)

        val error = response.body as ErrorBody
        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(error.code).isEqualTo("not-enabled")
    }

    @Test
    fun `gives the status and the error body of a refused call unchanged`() {
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check(null, "read")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller(flagOn = true, log = changes).next(GOAL, null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
    }

    private fun controller(flagOn: Boolean, log: ChangeLog): NextSliceController =
        NextSliceController(gate, { flagName -> flagOn && flagName == "lanes-wayfinder" }, NextSlice(log, listOf(LowestIssueFirst(), UnblocksRule())))

    @Test
    fun `gives slice 5 when slice 5 holds two slices and slice 1 holds none`() {
        accept("1")
        accept("5")
        accept("6", blockers = listOf("5"))
        accept("7", blockers = listOf("5"))

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("5")
    }

    @Test
    fun `counts the slices that wait through another open slice, not only the ones that wait directly`() {
        accept("2")
        accept("9")
        accept("10", blockers = listOf("9"))
        accept("11", blockers = listOf("10"))
        accept("12", blockers = listOf("2"))

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("9")
    }

    @Test
    fun `does not count a slice that waits only through a finished slice`() {
        accept("2")
        accept("9")
        accept("10", blockers = listOf("9"))
        accept("11", blockers = listOf("10"))
        finish("10")

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("2")
    }

    @Test
    fun `gives the reason about the count when the waiting work decides the slice`() {
        accept("1")
        accept("5")
        accept("6", blockers = listOf("5"))

        assertThat(nextSlice.next(GOAL)?.reason)
            .isEqualTo("No open slice blocks it, and 1 open slice waits for it, more than the next free slice.")
    }

    @Test
    fun `gives the reason about the lowest number when the next free slice waits on as much work`() {
        accept("2")
        accept("5")
        accept("6", blockers = listOf("2"))
        accept("7", blockers = listOf("5"))

        assertThat(nextSlice.next(GOAL)?.reason)
            .isEqualTo("No open slice blocks it, and it has the lowest number among the free slices that unblock the most work.")
    }

    @Test
    fun `gives slice 3 when it unblocks slice 1, though slice 2 is free and has a lower number than slice 3`() {
        accept("1", blockers = listOf("3"))
        accept("2")
        accept("3")

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("3")
    }

    @Test
    fun `gives the slice that is free once its blocker is finished`() {
        accept("1")
        accept("2", blockers = listOf("1"))
        finish("1")

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("2")
    }

    @Test
    fun `skips a slice that is started, and gives it again once it is given back`() {
        accept("1")
        accept("2")
        append("slice-started", mapOf("slice" to "1", "text" to "begin"))

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("2")

        append("slice-given-back", mapOf("slice" to "1", "reason" to "stopped"))

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("1")
    }

    @Test
    fun `skips a finished slice and gives no answer when nothing else is open`() {
        accept("1")
        finish("1")

        assertThat(nextSlice.next(GOAL)).isNull()
    }

    @Test
    fun `frees a slice when its removed blocker leaves it with no open blocker`() {
        accept("1")
        accept("2")
        append("blocker-added", mapOf("slice" to "1", "blocker" to "2"))

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("2")

        append("blocker-removed", mapOf("slice" to "1", "blocker" to "2"))

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("1")
    }

    @Test
    fun `refuses to answer when a blocker cannot be read, and names the change`() {
        append("slice-accepted", mapOf("slice" to "1", "goal" to GOAL, "blockers" to listOf(true)))

        assertThatThrownBy { nextSlice.next(GOAL) }
            .isInstanceOf(UnreadableChange::class.java)
            .hasMessageContaining("version 1")
            .hasMessageContaining("slice-accepted")
    }

    @Test
    fun `refuses to answer when a started change has no readable slice`() {
        accept("2")
        append("slice-started", mapOf("slice" to listOf("1")))

        assertThatThrownBy { nextSlice.next(GOAL) }.isInstanceOf(UnreadableChange::class.java)
    }

    @Test
    fun `reads a slice id given as a number as its text`() {
        append("slice-accepted", mapOf("slice" to 1, "goal" to GOAL, "blockers" to emptyList<String>()))

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("1")
    }

    @Test
    fun `ignores the slices of another goal`() {
        accept("1", goal = "other-goal")
        accept("2")

        assertThat(nextSlice.next(GOAL)?.slice).isEqualTo("2")
    }

    private fun accept(slice: String, goal: String = GOAL, blockers: List<String> = emptyList()) {
        append("slice-accepted", mapOf("slice" to slice, "goal" to goal, "blockers" to blockers))
    }

    private fun finish(slice: String) {
        append("slice-finished", mapOf("slice" to slice, "commit" to "abc1234"))
    }

    private fun append(kind: String, body: Map<String, Any?>) {
        changes.append(kind, body, "owner")
    }

    companion object {
        private const val GOAL = "prove-the-example-goal"
    }
}
