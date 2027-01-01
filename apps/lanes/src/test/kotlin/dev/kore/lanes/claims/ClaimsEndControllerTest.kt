package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpStatus

class ClaimsEndControllerTest {
    private val gate = mock(BearerGate::class.java)
    private val store = mock(ClaimStore::class.java)
    private val flagOn = { flagName: String -> flagName == "lanes-claims" }
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
    private val mergedBody = """{"reason":"merged"}"""
    private val openClaim = Claim("c-1", 11, "sbx-1", Role.WORKER, Instant.EPOCH, null, null)
    private val mergedClaim = openClaim.copy(endedAt = Instant.EPOCH, endReason = EndReason.MERGED)
    private val endToken = "Bearer t"

    private fun controller(flags: (String) -> Boolean = flagOn) = ClaimsEndController(storeProvider, gate, flags)

    @Test
    fun `returns 404 and writes nothing while the lanes-claims flag is off`() {
        val response = controller({ false }).endClaim("Bearer any-token", mergedBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, store, storeProvider)
    }

    @Test
    fun `returns 503 with no-durable-store and writes nothing when the store is absent`() {
        given(storeProvider.getIfUnique()).willReturn(null)

        val response = controller().endClaim(endToken, mergedBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat((response.body as ErrorBody).code).isEqualTo("no-durable-store")
        verifyNoInteractions(gate, store)
    }

    @Test
    fun `returns 403 when the token lacks write-request-state and calls no store end`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check(endToken, "write-request-state"))
            .willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller().endClaim(endToken, mergedBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 bad-request for given-back and calls no store end`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check(endToken, "write-request-state")).willReturn(GateVerdict.Admitted("ender"))

        val response = controller().endClaim(endToken, """{"reason":"given-back"}""", "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 bad-request when the body has no reason`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check(endToken, "write-request-state")).willReturn(GateVerdict.Admitted("ender"))

        val response = controller().endClaim(endToken, """{"reason":null}""", "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 200 with the claim ended as merged`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check(endToken, "write-request-state")).willReturn(GateVerdict.Admitted("ender"))
        given(store.end("c-1", EndReason.MERGED)).willReturn(ClaimOutcome.Done(mergedClaim))

        val response = controller().endClaim(endToken, mergedBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(mergedClaim)
        verify(store).end("c-1", EndReason.MERGED)
    }

    @Test
    fun `returns 400 bad-request and does not call the store end for a malformed body`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check(endToken, "write-request-state")).willReturn(GateVerdict.Admitted("ender"))

        val response = controller().endClaim(endToken, "not json", "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 404 claim-not-found when the store has no claim with the key`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check(endToken, "write-request-state")).willReturn(GateVerdict.Admitted("ender"))
        given(store.end("c-404", EndReason.MERGED))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.CLAIM_NOT_FOUND))

        val response = controller().endClaim(endToken, mergedBody, "c-404")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat((response.body as ErrorBody).code).isEqualTo("claim-not-found")
    }

    @Test
    fun `returns 409 claim-already-ended when the store refuses an ended claim with another reason`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check(endToken, "write-request-state")).willReturn(GateVerdict.Admitted("ender"))
        given(store.end("c-1", EndReason.SANDBOX_GONE))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.CLAIM_ALREADY_ENDED))

        val response = controller().endClaim(endToken, """{"reason":"sandbox-gone"}""", "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("claim-already-ended")
    }
}
