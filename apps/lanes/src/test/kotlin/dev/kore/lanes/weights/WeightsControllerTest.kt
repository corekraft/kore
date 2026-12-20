package dev.kore.lanes.weights

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class WeightsControllerTest {
    private val gate = mock(BearerGate::class.java)
    private val board = mock(WeightBoard::class.java)
    private val validBody = """{"weight":3,"reason":"r"}"""
    private val flagOn = { flagName: String -> flagName == "lanes-weights" }

    @Test
    fun `answers 404 and writes nothing while the lanes-weights flag is off`() {
        val controller = WeightsController(board, gate) { false }

        val response = controller.setWeight("alpha", "Bearer any-token", validBody)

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

        val response = controller.setWeight("alpha", "Bearer t", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 204 with no body and writes the weight when the gate admits the call`() {
        val controller = WeightsController(board, gate, flagOn)
        given(gate.check("Bearer t", "set-weight")).willReturn(GateVerdict.Admitted)

        val response = controller.setWeight("alpha", "Bearer t", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NO_CONTENT)
        assertThat(response.body).isNull()
        verify(board).setWeight("alpha", 3, "r")
    }

    @Test
    fun `answers 400 with the code weight-invalid and writes nothing for a weight of minus one`() {
        val controller = WeightsController(board, gate, flagOn)
        given(gate.check("Bearer t", "set-weight")).willReturn(GateVerdict.Admitted)

        val response = controller.setWeight("alpha", "Bearer t", """{"weight":-1,"reason":"r"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("weight-invalid")
        verifyNoInteractions(board)
    }

    @Test
    fun `answers 200 with the weights when the gate admits a read`() {
        val controller = WeightsController(board, gate, flagOn)
        val weights = listOf(ProductWeight(product = "alpha", weight = 3, share = 1.0, realShare = 0.0))
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted)
        given(board.listWeights()).willReturn(weights)

        val response = controller.listWeights("Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(weights)
    }
}
