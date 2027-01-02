package dev.kore.lanes.wayfinder.turns

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.InMemoryChangeLog
import dev.kore.lanes.wayfinder.accept.AcceptSlice
import dev.kore.lanes.wayfinder.accept.AcceptedSlice
import java.time.Clock
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class PacketTest {
    private val changes = InMemoryChangeLog(Clock.systemUTC())
    private val accepted = mock(AcceptSlice::class.java)
    private val gate = mock(BearerGate::class.java)
    private val ownerToken = "Bearer owner-token"

    @Test
    fun `gives both handoffs of a slice with two finished blockers`() {
        given(accepted.copyOf(10079)).willReturn(sliceWithBlockers(10077, 10078))
        brief("Ship the packet of each slice.")
        finish(10077)
        finish(10078)
        keep(10077, "Blocker one is done.")
        keep(10078, "Blocker two is done.")

        val packet = Packets(changes, accepted).of(10079)

        assertThat(packet?.goalBrief).isEqualTo("Ship the packet of each slice.")
        assertThat(packet?.handoffs).containsExactly(
            Handoff(slice = 10077, text = "Blocker one is done."),
            Handoff(slice = 10078, text = "Blocker two is done."),
        )
    }

    @Test
    fun `gives the newest brief of its own goal and the newest handoff of each blocker`() {
        given(accepted.copyOf(10079)).willReturn(sliceWithBlockers(10077))
        brief("Old brief of the goal.")
        briefOf("goal-other", "Brief of another goal, stored last.")
        brief("New brief of the goal.")
        finish(10077)
        keep(10077, "Old handoff of the blocker.")
        keep(10077, "New handoff of the blocker.")

        val packet = Packets(changes, accepted).of(10079)

        assertThat(packet?.goalBrief).isEqualTo("New brief of the goal.")
        assertThat(packet?.handoffs).containsExactly(Handoff(slice = 10077, text = "New handoff of the blocker."))
    }

    @Test
    fun `gives an empty list of handoffs for a slice with no blocker`() {
        given(accepted.copyOf(10079)).willReturn(sliceWithBlockers())
        brief("Ship the packet of each slice.")

        val packet = Packets(changes, accepted).of(10079)

        assertThat(packet?.handoffs).isEmpty()
    }

    @Test
    fun `leaves out a blocker that is not finished`() {
        given(accepted.copyOf(10079)).willReturn(sliceWithBlockers(10077, 10078))
        finish(10077)
        keep(10077, "Blocker one is done.")
        keep(10078, "Blocker two is not finished yet.")

        val packet = Packets(changes, accepted).of(10079)

        assertThat(packet?.handoffs).containsExactly(Handoff(slice = 10077, text = "Blocker one is done."))
    }

    @Test
    fun `answers 200 with the three fields, and kind data on each handoff, for a token with make-claim`() {
        given(gate.check(ownerToken, "make-claim")).willReturn(GateVerdict.Admitted("owner/lead"))
        given(accepted.copyOf(10079)).willReturn(sliceWithBlockers(10077))
        brief("Ship the packet of each slice.")
        finish(10077)
        keep(10077, "Blocker one is done.")

        val response = controller().packet(ownerToken, 10079)

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        val packet = response.body as Packet
        assertThat(packet.goalBrief).isEqualTo("Ship the packet of each slice.")
        assertThat(packet.slice.issue).isEqualTo(10079)
        assertThat(packet.handoffs).containsExactly(
            Handoff(slice = 10077, kind = "data", text = "Blocker one is done."),
        )
    }

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off`() {
        val controller = PacketController(gate, { false }, Packets(changes, accepted))

        val response = controller.packet(ownerToken, 10079)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 403 with the gate's refusal and gives no packet when the token lacks make-claim`() {
        val refusal = ErrorBody("forbidden", "The token lacks the scope make-claim.", "Ask for a token with make-claim.")
        given(gate.check(ownerToken, "make-claim")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, refusal))
        given(accepted.copyOf(10079)).willReturn(sliceWithBlockers())

        val response = controller().packet(ownerToken, 10079)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(refusal)
    }

    @Test
    fun `answers 404 and names the accept route when no slice of the issue was accepted`() {
        given(gate.check(ownerToken, "make-claim")).willReturn(GateVerdict.Admitted("owner/lead"))
        given(accepted.copyOf(10079)).willReturn(null)

        val response = controller().packet(ownerToken, 10079)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat((response.body as ErrorBody).next).contains("POST /wayfinder/slices")
    }

    private fun controller() = PacketController(gate, { it == "lanes-wayfinder" }, Packets(changes, accepted))

    private fun sliceWithBlockers(vararg blockers: Int) =
        AcceptedSlice(
            issue = 10079, goal = "goal-packet", title = "Build a packet", text = "Build it.",
            files = listOf("apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder/turns/Packet.kt"),
            blockers = blockers.toList(), by = "owner/lead", version = 1,
        )

    private fun brief(text: String) = briefOf("goal-packet", text)

    private fun briefOf(goal: String, text: String) {
        changes.append("goal-briefed", mapOf("goal" to goal, "text" to text), "owner/lead")
    }

    private fun finish(slice: Int) {
        changes.append("slice-finished", mapOf("slice" to slice, "commit" to "abc1234"), "owner/lead")
    }

    private fun keep(slice: Int, text: String) {
        changes.append("handoff-kept", mapOf("slice" to slice, "text" to text), "owner/lead")
    }
}
