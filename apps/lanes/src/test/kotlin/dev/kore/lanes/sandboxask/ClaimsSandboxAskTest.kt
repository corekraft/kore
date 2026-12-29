package dev.kore.lanes.sandboxask

import dev.kore.lanes.claims.Claim
import dev.kore.lanes.claims.ClaimFilter
import dev.kore.lanes.claims.ClaimOutcome
import dev.kore.lanes.claims.ClaimStore
import dev.kore.lanes.claims.ClaimsController
import dev.kore.lanes.claims.Role
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpStatus

class ClaimsSandboxAskTest {
    private val gate = mock(BearerGate::class.java)
    private val store = mock(ClaimStore::class.java)
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
    private val github = FakeGitHubPort().apply {
        hold(
            number = 31,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
    }
    private val port = FakeSandboxAskPort()
    private val flagOn = { flagName: String -> flagName == "lanes-claims" }
    private val flagOff = { _: String -> false }
    private val body = """{"leaf":31,"role":"worker"}"""

    @Test
    fun `one claim starts one sandbox with no hand step`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Admitted("caller"))
        val claim = claim("sbx-1")
        given(store.byRequest("claim-request-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 31))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        given(store.openWithKey(31, "sbx-1", Role.WORKER, "claim-request-1", "c-101"))
            .willReturn(ClaimOutcome.Done(claim))

        val response = ClaimsController(storeProvider, gate, flagOn, github, port)
            .makeClaim("Bearer t", body, "claim-request-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isEqualTo(claim)
        assertThat(port.asks).hasSize(1)
        val ask = port.asks.single()
        assertThat(ask.key).isEqualTo("lanes-claim-ba64233196299ac3209e3f81cc302d3a3112b14b9d2f0c0b269")
        assertThat(ask.request.holder).isEqualTo("caller")
        assertThat(ask.request.suborg).isEqualTo("factory")
        assertThat(ask.request.lane).isEqualTo("lanes")
        assertThat(ask.request.product).isEqualTo("lanes")
        assertThat(ask.request.idea).isEqualTo("leaf-31")
        assertThat(ask.request.live).isFalse()
    }

    @Test
    fun `a repeat of the same claim key starts no second sandbox`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Admitted("caller"))
        val claim = claim("sbx-1")
        given(store.storedOutcome("claim-request-1", 31, Role.WORKER, null))
            .willReturn(null, ClaimOutcome.Done(claim))
        given(store.byRequest("claim-request-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 31))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        given(store.openWithKey(31, "sbx-1", Role.WORKER, "claim-request-1", "c-101"))
            .willReturn(ClaimOutcome.Done(claim))
        val controller = ClaimsController(storeProvider, gate, flagOn, github, port)

        val first = controller.makeClaim("Bearer t", body, "claim-request-1")
        val repeat = controller.makeClaim("Bearer t", body, "claim-request-1")

        assertThat(first.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(repeat.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(repeat.body).isEqualTo(first.body)
        assertThat(port.asks).hasSize(1)
        assertThat(port.sandboxes).hasSize(1)
    }

    @Test
    fun `with the flag off the claim endpoint answers as before and the port gets no ask`() {
        val response = ClaimsController(storeProvider, gate, flagOff, github, port)
            .makeClaim("Bearer t", body, "claim-request-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat(port.asks).isEmpty()
    }

    private fun claim(sandbox: String) =
        Claim(
            key = "c-101",
            leaf = 31,
            sandbox = sandbox,
            role = Role.WORKER,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
        )
}
