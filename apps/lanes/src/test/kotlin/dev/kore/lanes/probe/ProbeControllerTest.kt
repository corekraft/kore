package dev.kore.lanes.probe

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class ProbeControllerTest {
    private val gate = mock(BearerGate::class.java)

    @Test
    fun `answers 404 and asks no gate while the lanes-claims flag is off`() {
        val controller = ProbeController(gate) { false }

        val response = controller.read("Bearer any-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 200 when the flag is on and the gate admits the call`() {
        val controller = ProbeController(gate) { flagName -> flagName == "lanes-claims" }
        given(gate.check(null, "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = controller.read(null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(ProbeResponse(status = "ok"))
    }

    @Test
    fun `gives the status and the error body of a refused call unchanged`() {
        val controller = ProbeController(gate) { flagName -> flagName == "lanes-claims" }
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check(null, "read")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.read(null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
    }
}
