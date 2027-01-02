package dev.kore.lanes.wayfinder

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.time.Clock
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class WayfinderControllerTest {
    private val gate = mock(BearerGate::class.java)
    private val changes = InMemoryChangeLog(Clock.systemUTC())

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off`() {
        val controller = WayfinderController(gate, { false }, changes)

        val response = controller.version("Bearer any-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 200 with version 0 when the change log is empty and the gate admits the call`() {
        val controller = WayfinderController(gate, { flagName -> flagName == "lanes-wayfinder" }, changes)
        given(gate.check(null, "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = controller.version(null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(WayfinderVersion(version = 0))
    }

    @Test
    fun `answers 200 with the version of the last change when the gate admits the call`() {
        val controller = WayfinderController(gate, { flagName -> flagName == "lanes-wayfinder" }, changes)
        changes.append("goal", emptyMap(), "caller")
        changes.append("goal", emptyMap(), "caller")
        given(gate.check(null, "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = controller.version(null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(WayfinderVersion(version = 2))
    }

    @Test
    fun `answers 503 with the code not-enabled and names spring datasource url when no database is set`() {
        val controller = WayfinderController(gate, { flagName -> flagName == "lanes-wayfinder" }, NoDatabaseChangeLog())
        given(gate.check(null, "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = controller.version(null)

        val error = response.body as ErrorBody
        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(error.code).isEqualTo("not-enabled")
        assertThat(error.message).contains("spring.datasource.url")
    }

    @Test
    fun `gives the status and the error body of a refused call unchanged`() {
        val controller = WayfinderController(gate, { flagName -> flagName == "lanes-wayfinder" }, changes)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check(null, "read")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.version(null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
    }
}
