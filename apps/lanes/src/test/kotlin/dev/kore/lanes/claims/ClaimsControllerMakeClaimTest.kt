package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class ClaimsControllerMakeClaimTest {
    private val gate = mock(BearerGate::class.java)
    private val store = mock(ClaimStore::class.java)
    private val flagOn = { flagName: String -> flagName == "lanes-claims" }
    private val validBody = """{"leaf":11,"sandbox":"sbx-1","role":"worker"}"""

    @Test
    fun `returns 404 and writes nothing while the lanes-claims flag is off`() {
        val controller = ClaimsController(store, gate) { false }

        val response = controller.makeClaim("Bearer any-token", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, store)
    }

    @Test
    fun `returns 403 when the token lacks the make-claim scope`() {
        val controller = ClaimsController(store, gate, flagOn)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.makeClaim("Bearer t", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 201 and the claim when making a claim on a free leaf`() {
        val controller = ClaimsController(store, gate, flagOn)
        admit()
        val claim = Claim(
            key = "c-1",
            leaf = 11,
            sandbox = "sbx-1",
            role = Role.WORKER,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
        )
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.open(11, "sbx-1", Role.WORKER, "idempotency-key-1"))
            .willReturn(ClaimOutcome.Done(claim))

        val response = controller.makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isEqualTo(claim)
    }

    @Test
    fun `returns 200 and the same claim on a repeated call with the same leaf and sandbox`() {
        val controller = ClaimsController(store, gate, flagOn)
        admit()
        val claim = Claim(
            key = "c-1",
            leaf = 11,
            sandbox = "sbx-1",
            role = Role.WORKER,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
        )
        given(store.byRequest("idempotency-key-1")).willReturn(claim)
        given(store.open(11, "sbx-1", Role.WORKER, "idempotency-key-1"))
            .willReturn(ClaimOutcome.Done(claim))

        val response = controller.makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(claim)
    }

    @Test
    fun `returns 409 with code leaf-already-claimed when another sandbox holds the leaf`() {
        val controller = ClaimsController(store, gate, flagOn)
        admit()
        given(store.byRequest("idempotency-key-2")).willReturn(null)
        given(store.open(11, "sbx-2", Role.WORKER, "idempotency-key-2"))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))

        val response = controller.makeClaim("Bearer t", """{"leaf":11,"sandbox":"sbx-2","role":"worker"}""", "idempotency-key-2")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(error.next).contains("Pick another leaf, or wait until the claim ends")
    }

    @Test
    fun `returns 400 when the body has no leaf`() {
        val controller = ClaimsController(store, gate, flagOn)
        admit()

        val response = controller.makeClaim("Bearer t", """{"sandbox":"sbx-1","role":"worker"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 when the body has no sandbox`() {
        val controller = ClaimsController(store, gate, flagOn)
        admit()

        val response = controller.makeClaim("Bearer t", """{"leaf":11,"role":"worker"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 when the body has no role`() {
        val controller = ClaimsController(store, gate, flagOn)
        admit()

        val response = controller.makeClaim("Bearer t", """{"leaf":11,"sandbox":"sbx-1"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 when the idempotency key is missing`() {
        val controller = ClaimsController(store, gate, flagOn)
        admit()

        val response = controller.makeClaim("Bearer t", validBody, null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 when the leaf is less than 1`() {
        val controller = ClaimsController(store, gate, flagOn)
        admit()

        val response = controller.makeClaim("Bearer t", """{"leaf":0,"sandbox":"sbx-1","role":"worker"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    private fun admit() {
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Admitted)
    }
}
