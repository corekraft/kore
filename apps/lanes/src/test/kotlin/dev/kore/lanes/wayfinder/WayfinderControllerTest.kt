package dev.kore.lanes.wayfinder

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class WayfinderControllerTest {
    private val gate = mock(BearerGate::class.java)

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off`() {
        val controller = WayfinderController(gate) { false }

        val response = controller.version("Bearer any-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 200 with version 0 when the flag is on and the gate admits the call`() {
        val controller = WayfinderController(gate) { flagName -> flagName == "lanes-wayfinder" }
        given(gate.check(null, "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = controller.version(null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(WayfinderVersion(version = 0))
    }

    @Test
    fun `gives the status and the error body of a refused call unchanged`() {
        val controller = WayfinderController(gate) { flagName -> flagName == "lanes-wayfinder" }
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check(null, "read")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.version(null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
    }
}
