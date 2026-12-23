package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class ClaimsControllerTest {
    private val claim = Claim("c-1", 11, "sbx-1", Role.WORKER, Instant.EPOCH, null, null)
    private val body = """{"leaf":11,"sandbox":"sbx-1","role":"worker"}"""

    private fun controller(store: ClaimStore, gate: BearerGate, flagOn: Boolean = true) =
        ClaimsController(store, gate) { flagOn }

    private fun admitted(): BearerGate {
        val gate = mock(BearerGate::class.java)
        doReturn(GateVerdict.Admitted).`when`(gate).check("Bearer t", "make-claim")
        return gate
    }

    @Test
    fun `answers 404 and opens nothing while the flag is off`() {
        val store = mock(ClaimStore::class.java)

        val answer = controller(store, admitted(), flagOn = false).make("Bearer t", "key-1", body)

        assertThat(answer.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(store)
    }

    @Test
    fun `answers 403 and opens nothing when the token lacks make-claim`() {
        val store = mock(ClaimStore::class.java)
        val gate = mock(BearerGate::class.java)
        val refusal = GateVerdict.Refused(HttpStatus.FORBIDDEN, ErrorBody("forbidden", "The token lacks the scope.", "Send a token with make-claim."))
        doReturn(refusal).`when`(gate).check("Bearer t", "make-claim")

        val answer = controller(store, gate).make("Bearer t", "key-1", body)

        assertThat(answer.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        verifyNoInteractions(store)
    }

    @Test
    fun `answers 400 with the next step and opens nothing when the Idempotency-Key header is missing, blank or too long`() {
        val store = mock(ClaimStore::class.java)

        listOf(null, " ", "k".repeat(65)).forEach { key ->
            val answer = controller(store, admitted()).make("Bearer t", key, body)

            assertThat(answer.statusCode).describedAs("key $key").isEqualTo(HttpStatus.BAD_REQUEST)
            assertThat((answer.body as ErrorBody).next).contains("Idempotency-Key")
        }
        verifyNoInteractions(store)
    }

    @Test
    fun `answers 201 with the claim when the key opens a new claim`() {
        val store = mock(ClaimStore::class.java)
        doReturn(ClaimOutcome.Done(claim, created = true)).`when`(store).open(11, "sbx-1", Role.WORKER, "key-1")

        val answer = controller(store, admitted()).make("Bearer t", "key-1", body)

        assertThat(answer.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(answer.body).isEqualTo(claimAnswerOf(claim))
    }

    @Test
    fun `answers 200 with the same claim when the key repeats an open`() {
        val store = mock(ClaimStore::class.java)
        doReturn(ClaimOutcome.Done(claim)).`when`(store).open(11, "sbx-1", Role.WORKER, "key-1")

        val answer = controller(store, admitted()).make("Bearer t", "key-1", body)

        assertThat(answer.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(answer.body).isEqualTo(claimAnswerOf(claim))
    }

    @Test
    fun `answers 409 leaf-already-claimed when another sandbox holds the leaf`() {
        val store = mock(ClaimStore::class.java)
        doReturn(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED)).`when`(store).open(11, "sbx-1", Role.WORKER, "key-1")

        val answer = controller(store, admitted()).make("Bearer t", "key-1", body)

        assertThat(answer.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(answer.body).isEqualTo(leafClaimedError(11))
    }

    @Test
    fun `answers 400 and passes on the store's message when the key opened a claim for another leaf`() {
        val store = mock(ClaimStore::class.java)
        doThrow(IdempotencyKeyReused("Idempotency-Key key-1 already opened claim c-1 for leaf 12.")).`when`(store)
            .open(11, "sbx-1", Role.WORKER, "key-1")

        val answer = controller(store, admitted()).make("Bearer t", "key-1", body)

        assertThat(answer.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((answer.body as ErrorBody).message).contains("already opened claim c-1")
    }
}
