package dev.kore.lanes.weights

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.verifyNoMoreInteractions
import org.springframework.http.HttpStatus

class SlotsControllerTest {
    private val gate = mock(BearerGate::class.java)
    private val board = mock(SlotBoard::class.java)
    private val validBody = """{"total":4,"reason":"r","version":0}"""
    private val flagOn = { flagName: String -> flagName == "lanes-weights" }

    @Test
    fun `answers 404 and writes nothing while the lanes-weights flag is off`() {
        val controller = SlotsController(board, gate) { false }

        val response = controller.setSlots("Bearer any-token", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, board)
    }

    @Test
    fun `answers 404 and reads nothing while the lanes-weights flag is off`() {
        val controller = SlotsController(board, gate) { false }

        val response = controller.getSlots("Bearer any-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, board)
    }

    @Test
    fun `answers 403 and writes nothing when the token lacks the set-weight scope`() {
        val controller = SlotsController(board, gate, flagOn)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "set-weight")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.setSlots("Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 403 and reads nothing when the token lacks the read scope`() {
        val controller = SlotsController(board, gate, flagOn)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.getSlots("Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 204 with no body, and passes the key and the version to the board, when the gate admits the call`() {
        val controller = SlotsController(board, gate, flagOn)
        admitSet()
        given(board.setSlots("key-1", 4, "r", 0, "caller")).willReturn(SetSlotsOutcome.Written)

        val response = controller.setSlots("Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NO_CONTENT)
        assertThat(response.body).isNull()
        verify(board).setSlots("key-1", 4, "r", 0, "caller")
        verifyNoMoreInteractions(board)
    }

    @Test
    fun `answers 204 to a repeat of a completed key, and sends the board the same key again`() {
        val controller = SlotsController(board, gate, flagOn)
        admitSet()
        given(board.setSlots("key-1", 4, "r", 0, "caller")).willReturn(SetSlotsOutcome.Repeated)

        val response = controller.setSlots("Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NO_CONTENT)
        verify(board).setSlots("key-1", 4, "r", 0, "caller")
    }

    @Test
    fun `answers 400 with the code bad-request and writes nothing when the Idempotency-Key header is missing`() {
        val controller = SlotsController(board, gate, flagOn)
        admitSet()

        val response = controller.setSlots("Bearer t", null, validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 400 with the code bad-request and writes nothing when the Idempotency-Key is longer than 64 characters`() {
        val controller = SlotsController(board, gate, flagOn)
        admitSet()

        val response = controller.setSlots("Bearer t", "k".repeat(65), validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 400 with the code bad-request and writes nothing for a total of minus one`() {
        val controller = SlotsController(board, gate, flagOn)
        admitSet()

        val response = controller.setSlots("Bearer t", "key-1", """{"total":-1,"reason":"r","version":0}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 400 with the code bad-request and writes nothing when the body has no version`() {
        val controller = SlotsController(board, gate, flagOn)
        admitSet()

        val response = controller.setSlots("Bearer t", "key-1", """{"total":4,"reason":"r"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 400 with the code reason-refused and writes nothing for a reason with a joined token`() {
        val controller = SlotsController(board, gate, flagOn)
        admitSet()
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")

        val response =
            controller.setSlots("Bearer t", "key-1", """{"total":4,"reason":"$token","version":0}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("reason-refused")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 409 with the code version-stale and a next step to read GET slots when the version is not current`() {
        val controller = SlotsController(board, gate, flagOn)
        admitSet()
        given(board.setSlots("key-1", 4, "r", 0, "caller")).willReturn(SetSlotsOutcome.StaleVersion(current = 2))

        val response = controller.setSlots("Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("version-stale")
        assertThat(error.next).contains("GET /slots").contains("version 0")
    }

    @Test
    fun `refuses a second use of a key with other content as key reused, with the code bad-request`() {
        val controller = SlotsController(board, gate, flagOn)
        admitSet()
        given(board.setSlots("key-1", 4, "r", 0, "caller")).willReturn(SetSlotsOutcome.KeyReused)

        val response = controller.setSlots("Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).contains("key reused").contains("keys and versions stay in the Lanes database")
    }

    @Test
    fun `answers 200 with the slots when the gate admits a read`() {
        val controller = SlotsController(board, gate, flagOn)
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("caller"))
        val slots = SlotView(total = 4, usedByWorkers = 1, version = 2)
        given(board.getSlots()).willReturn(GetSlotsOutcome.Done(slots))

        val response = controller.getSlots("Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(slots)
    }

    @Test
    fun `answers 503 with the refusal cause when the open worker claim count is refused`() {
        val controller = SlotsController(board, gate, flagOn)
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("caller"))
        val refused = GitHubResult.Refused("no-durable-store", "This Lanes install has no claim database")
        given(board.getSlots()).willReturn(GetSlotsOutcome.Refused(refused))

        val response = controller.getSlots("Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("no-durable-store")
        assertThat(error.message).isEqualTo("This Lanes install has no claim database")
    }

    private fun admitSet() {
        given(gate.check("Bearer t", "set-weight")).willReturn(GateVerdict.Admitted("caller"))
    }
}
