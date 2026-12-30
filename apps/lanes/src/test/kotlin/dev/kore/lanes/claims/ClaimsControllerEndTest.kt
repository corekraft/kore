package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.sandboxask.FakeSandboxAskPort
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpStatus

class ClaimsControllerEndTest {
    private val gate = mock(BearerGate::class.java)
    private val store = mock(ClaimStore::class.java)
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
    private val flagOn = { flagName: String -> flagName == "lanes-claims" }
    private val sandboxAsk = FakeSandboxAskPort()
    private val port = FakeGitHubPort().apply {
        hold(
            number = 11,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
    }
    private val caller = "caller-azp/caller-sub"
    private val open = Claim("c-1", 11, "sbx-1", Role.WORKER, Instant.EPOCH, null, null, caller)
    private val merged = open.copy(endedAt = Instant.EPOCH, endReason = EndReason.MERGED)
    private val sandboxGone = open.copy(endedAt = Instant.EPOCH, endReason = EndReason.SANDBOX_GONE)
    private val mergedBody = """{"reason":"merged"}"""
    private val sandboxGoneBody = """{"reason":"sandbox-gone"}"""

    private fun controller(flags: (String) -> Boolean = flagOn) =
        ClaimsController(storeProvider, gate, flags, port, sandboxAsk, log = {})

    private fun admitWriter() {
        given(gate.check("Bearer t", "write-request-state"))
            .willReturn(GateVerdict.Admitted(caller, heldScopes = setOf("write-request-state")))
    }

    @Test
    fun `ends the claim as merged and answers 200 with the claim and its end reason`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admitWriter()
        given(store.end("c-1", EndReason.MERGED, null, caller)).willReturn(ClaimOutcome.Done(merged))

        val response = controller().endClaim("Bearer t", mergedBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body as Claim).isEqualTo(merged)
        assertThat((response.body as Claim).endReason).isEqualTo(EndReason.MERGED)
    }

    @Test
    fun `answers 201 to a new claim on the same leaf after the claim ended as sandbox-gone`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admitWriter()
        given(store.end("c-1", EndReason.SANDBOX_GONE, null, caller)).willReturn(ClaimOutcome.Done(sandboxGone))
        val ended = controller().endClaim("Bearer t", sandboxGoneBody, "c-1")
        assertThat(ended.statusCode).isEqualTo(HttpStatus.OK)

        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Admitted("test-user"))
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-2")
        val fresh = Claim("c-2", 11, "sbx-1", Role.WORKER, Instant.EPOCH, null, null, "test-user")
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "key-2", "c-2", "test-user"))
            .willReturn(ClaimOutcome.Done(fresh))

        val created = controller().makeClaim("Bearer t", """{"leaf":11,"role":"worker"}""", "key-2")

        assertThat(created.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat((created.body as Claim).key).isEqualTo("c-2")
    }

    @Test
    fun `answers 400 bad-request for the reason given-back and names the give-back route, and ends no claim`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admitWriter()

        val response = controller().endClaim("Bearer t", """{"reason":"given-back"}""", "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.next).contains("/claims/{key}/give-back")
        verifyNoInteractions(store)
    }

    @Test
    fun `answers 400 bad-request for a reason other than merged or sandbox-gone, and ends no claim`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admitWriter()

        val response = controller().endClaim("Bearer t", """{"reason":"abandoned"}""", "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `answers 200 with the same claim when the claim already ended with the same reason`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admitWriter()
        given(store.end("c-1", EndReason.SANDBOX_GONE, null, caller)).willReturn(ClaimOutcome.Done(sandboxGone))

        val response = controller().endClaim("Bearer t", sandboxGoneBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body as Claim).isEqualTo(sandboxGone)
    }

    @Test
    fun `answers 409 claim-already-ended when the claim already ended with another reason`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admitWriter()
        given(store.end("c-1", EndReason.MERGED, null, caller))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.CLAIM_ALREADY_ENDED))

        val response = controller().endClaim("Bearer t", mergedBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("claim-already-ended")
    }

    @Test
    fun `answers 403 to a token with make-claim but without write-request-state, and ends no claim`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "write-request-state"))
            .willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller().endClaim("Bearer t", mergedBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(store)
    }

    @Test
    fun `answers 404 claim-not-found for a key that no claim holds`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admitWriter()
        given(store.end("c-999", EndReason.MERGED, null, caller))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.CLAIM_NOT_FOUND))

        val response = controller().endClaim("Bearer t", mergedBody, "c-999")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat((response.body as ErrorBody).code).isEqualTo("claim-not-found")
    }

    @Test
    fun `answers 404 and writes nothing while the lanes-claims flag is off`() {
        val response = controller { false }.endClaim("Bearer t", mergedBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, store, storeProvider)
    }
}
