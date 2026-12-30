package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.security.ProductClaim
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyString
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpStatus

class ClaimsControllerGiveBackTest {
    private val gate = mock(BearerGate::class.java)
    private val store = mock(ClaimStore::class.java)
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
    private val logged = mutableListOf<String>()
    private val flagOn = { flagName: String -> flagName == "lanes-claims" }
    private val giveBackScopes = setOf("make-claim", "order-queue")
    private val holder = "holder-azp/holder-sub"
    private val reason = "Worker is done"
    private val reasonBody = """{"reason":"$reason"}"""
    private val open = Claim("c-1", 11, "sbx-1", Role.WORKER, Instant.EPOCH, null, null, holder)
    private val ended = open.copy(endedAt = Instant.EPOCH, endReason = EndReason.GIVEN_BACK)

    private fun controller(flags: (String) -> Boolean = flagOn) =
        ClaimsController(storeProvider, gate, flags, FakeGitHubPort(), log = { logged.add(it) })

    private fun admit(
        identity: String,
        scopes: Set<String> = setOf("make-claim"),
        productClaim: ProductClaim = ProductClaim.Missing,
    ) {
        given(gate.checkAnyOf("Bearer t", giveBackScopes))
            .willReturn(GateVerdict.Admitted(identity, productClaim, scopes))
    }

    @Test
    fun `answers 404 and reads nothing while the lanes-claims flag is off`() {
        val response = controller { false }.giveBackClaim("Bearer t", reasonBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, store, storeProvider)
    }

    @Test
    fun `ends the claim with the reason and the name of the holder when the holder gives it back`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit(holder)
        given(store.byKey("c-1")).willReturn(open)
        given(store.productOf("c-1")).willReturn(null)
        given(store.end("c-1", EndReason.GIVEN_BACK, reason, holder)).willReturn(ClaimOutcome.Done(ended))

        val response = controller().giveBackClaim("Bearer t", reasonBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(ended)
    }

    @Test
    fun `lets the envoy of the product give back the claim and stores the envoy as the one who ended it`() {
        val envoy = "envoy-azp/envoy-sub"
        given(storeProvider.getIfUnique()).willReturn(store)
        admit(envoy, setOf("order-queue"), ProductClaim.One("alpha"))
        given(store.byKey("c-1")).willReturn(open)
        given(store.productOf("c-1")).willReturn("alpha")
        given(store.end("c-1", EndReason.GIVEN_BACK, reason, envoy)).willReturn(ClaimOutcome.Done(ended))

        val response = controller().giveBackClaim("Bearer t", reasonBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
    }

    @Test
    fun `refuses a second caller with the make-claim scope as forbidden, and ends no claim`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit("other-azp/other-sub")
        given(store.byKey("c-1")).willReturn(open)
        given(store.productOf("c-1")).willReturn(null)

        val response = controller().giveBackClaim("Bearer t", reasonBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat((response.body as ErrorBody).code).isEqualTo("forbidden")
        verify(store, never()).end(anyString(), any<EndReason>(), anyString(), anyString())
    }

    @Test
    fun `names no holder in the answer or the log line of a refused give-back`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit("other-azp/other-sub")
        given(store.byKey("c-1")).willReturn(open)
        given(store.productOf("c-1")).willReturn(null)

        val response = controller().giveBackClaim("Bearer t", reasonBody, "c-1")

        assertThat(response.body.toString()).doesNotContain(holder)
        assertThat(logged.joinToString("\n")).isNotEmpty().doesNotContain(holder)
    }

    @Test
    fun `takes the name of the ender from the token and ignores a name in the body`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit(holder)
        given(store.byKey("c-1")).willReturn(open)
        given(store.productOf("c-1")).willReturn(null)
        given(store.end("c-1", EndReason.GIVEN_BACK, reason, holder)).willReturn(ClaimOutcome.Done(ended))

        val response = controller().giveBackClaim("Bearer t", """{"reason":"$reason","holder":"someone-else"}""", "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
    }

    @Test
    fun `refuses a reason with a token-like hash as bad-request, ends no claim, and logs nothing`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit(holder)
        given(store.byKey("c-1")).willReturn(open)
        given(store.productOf("c-1")).willReturn(null)
        val hash = listOf("a1b2c3d4", "e5f6a7b8", "a1b2c3d4", "e5f6a7b8").joinToString("")

        val response = controller().giveBackClaim("Bearer t", """{"reason":"Failed with hash $hash"}""", "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        assertThat(response.body.toString()).doesNotContain(hash)
        verify(store, never()).end(anyString(), any<EndReason>(), anyString(), anyString())
        assertThat(logged).isEmpty()
    }

    @Test
    fun `answers the holder 200 with the same claim on a repeat after the claim ended`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit(holder)
        given(store.byKey("c-1")).willReturn(ended)
        given(store.productOf("c-1")).willReturn(null)
        given(store.end("c-1", EndReason.GIVEN_BACK, reason, holder)).willReturn(ClaimOutcome.Done(ended))

        val response = controller().giveBackClaim("Bearer t", reasonBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(ended)
    }

    @Test
    fun `refuses a caller who is not permitted as forbidden also after the claim ended`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit("other-azp/other-sub")
        given(store.byKey("c-1")).willReturn(ended)
        given(store.productOf("c-1")).willReturn(null)

        val response = controller().giveBackClaim("Bearer t", reasonBody, "c-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat((response.body as ErrorBody).code).isEqualTo("forbidden")
    }

    @Test
    fun `answers 404 with claim-not-found for a key that no claim holds`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit(holder)
        given(store.byKey("c-999")).willReturn(null)

        val response = controller().giveBackClaim("Bearer t", reasonBody, "c-999")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat((response.body as ErrorBody).code).isEqualTo("claim-not-found")
    }
}
