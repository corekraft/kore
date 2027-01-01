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

class WeightsControllerTest {
    private val gate = mock(BearerGate::class.java)
    private val board = mock(WeightBoard::class.java)
    private val validBody = """{"weight":3,"reason":"r","version":0}"""
    private val flagOn = { flagName: String -> flagName == "lanes-weights" }

    @Test
    fun `answers 404 and writes nothing while the lanes-weights flag is off`() {
        val controller = WeightsController(board, gate) { false }

        val response = controller.setWeight("alpha", "Bearer any-token", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, board)
    }

    @Test
    fun `answers 404 and lists nothing while the lanes-weights flag is off`() {
        val controller = WeightsController(board, gate) { false }

        val response = controller.listWeights("Bearer any-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, board)
    }

    @Test
    fun `answers 403 and writes nothing when the token lacks the set-weight scope`() {
        val controller = WeightsController(board, gate, flagOn)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "set-weight")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.setWeight("alpha", "Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 204 with no body, and passes the key and the version to the board, when the gate admits the call`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()
        given(board.setWeight("key-1", "alpha", 3, "r", 0, "caller")).willReturn(SetWeightOutcome.Written)

        val response = controller.setWeight("alpha", "Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NO_CONTENT)
        assertThat(response.body).isNull()
        verify(board).setWeight("key-1", "alpha", 3, "r", 0, "caller")
        verifyNoMoreInteractions(board)
    }

    @Test
    fun `answers 204 to a repeat of a completed key, and sends the board the same key again`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()
        given(board.setWeight("key-1", "alpha", 3, "r", 0, "caller")).willReturn(SetWeightOutcome.Repeated)

        val response = controller.setWeight("alpha", "Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NO_CONTENT)
        verify(board).setWeight("key-1", "alpha", 3, "r", 0, "caller")
    }

    @Test
    fun `answers 400 with the code bad-request and writes nothing when the product is not a slug`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()

        val response = controller.setWeight("Alpha", "Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).contains("Alpha").contains("not a slug")
        assertThat(error.next).contains("slug")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 400 with the code bad-request and writes nothing when the Idempotency-Key header is missing`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()

        val response = controller.setWeight("alpha", "Bearer t", null, validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 400 with the code bad-request and writes nothing when the Idempotency-Key is longer than 64 characters`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()

        val response = controller.setWeight("alpha", "Bearer t", "k".repeat(65), validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 400 with the code bad-request and writes nothing when the body has no version`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()

        val response = controller.setWeight("alpha", "Bearer t", "key-1", """{"weight":3,"reason":"r"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 409 with the code version-stale and a next step to read GET weights, when the version is not current`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()
        given(board.setWeight("key-1", "alpha", 3, "r", 0, "caller")).willReturn(SetWeightOutcome.StaleVersion(current = 2))

        val response = controller.setWeight("alpha", "Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("version-stale")
        assertThat(error.next).contains("GET /weights").contains("version 0")
    }

    @Test
    fun `refuses a second use of a key with other content as key reused, with the code bad-request`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()
        given(board.setWeight("key-1", "alpha", 3, "r", 0, "caller")).willReturn(SetWeightOutcome.KeyReused)

        val response = controller.setWeight("alpha", "Bearer t", "key-1", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).contains("key reused")
    }

    @Test
    fun `says in the key-reused answer that keys and versions last after a restart only with a database`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()
        given(board.setWeight("key-1", "alpha", 3, "r", 0, "caller")).willReturn(SetWeightOutcome.KeyReused)

        val response = controller.setWeight("alpha", "Bearer t", "key-1", validBody)

        assertThat((response.body as ErrorBody).message).isEqualTo(
            "Refused, key reused: the Idempotency-Key completed for another weight change. " +
                "Lanes keeps the key of each change that it answered with 204. " +
                "With a database, Lanes keeps keys and versions after a restart. " +
                "Without a database, they last until a restart.",
        )
    }

    @Test
    fun `answers 400 with the code weight-invalid and writes nothing for a weight of minus one`() {
        val controller = WeightsController(board, gate, flagOn)
        admit()

        val response = controller.setWeight("alpha", "Bearer t", "key-1", """{"weight":-1,"reason":"r","version":0}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("weight-invalid")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 200 with the weights when the gate admits a read`() {
        val controller = WeightsController(board, gate, flagOn)
        val weights = listOf(ProductWeight(product = "alpha", weight = 3, share = 1.0, realShare = 0.0, version = 1))
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("caller"))
        given(board.listWeights()).willReturn(ListWeightsOutcome.Done(weights))

        val response = controller.listWeights("Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(weights)
    }

    @Test
    fun `answers 503 with the refusal cause when the open claim count cannot read a claimed leaf`() {
        val controller = WeightsController(board, gate, flagOn)
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("caller"))
        val refused = GitHubResult.Refused("github-unavailable", "GitHub is down.")
        given(board.listWeights()).willReturn(ListWeightsOutcome.Refused(refused))

        val response = controller.listWeights("Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("github-unavailable")
        assertThat(error.message).isEqualTo("GitHub is down.")
        assertThat(error.next)
            .isEqualTo("Read the message. Do the fix that it names, then call this route again. If GitHub did not answer, retry later.")
    }

    @Test
    fun `gives the next text of issue-not-found with the leaf of the open claim when GitHub cannot read that leaf`() {
        val controller = WeightsController(board, gate, flagOn)
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("caller"))
        val refused = GitHubResult.Refused("issue-not-found", "Issue 21 is not on the repository.", leaf = 21)
        given(board.listWeights()).willReturn(ListWeightsOutcome.Refused(refused))

        val response = controller.listWeights("Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("issue-not-found")
        assertThat(error.message).isEqualTo("Issue 21 is not on the repository.")
        assertThat(error.next)
            .isEqualTo(
                "Leaf 21 has no issue on GitHub. End its claim, or have the envoy remove it from the queue, then call this route again.",
            )
    }

    private fun admit() {
        given(gate.check("Bearer t", "set-weight")).willReturn(GateVerdict.Admitted("caller"))
    }
}
