package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.PersonValues
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletResponse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.JwtException

@ExtendWith(OutputCaptureExtension::class)
class PersonRefusalAuditTest {
    private val person = PersonValues("kore-terminal", "made-up-person")
    private val request = MockHttpServletRequest("GET", "/api/v1/agent-sandboxes/sbx-1")
        .apply { addHeader("Authorization", "Bearer made-up-token") }
    private val response = MockHttpServletResponse()
    private val refuses = FilterChain { _, answer -> (answer as HttpServletResponse).status = 403 }

    private fun filter(failure: RuntimeException) =
        PersonRefusalAudit(PlatformTokenCallers({ throw failure }, person))

    @ParameterizedTest(name = "a check of who calls that fails with {0} leaves the answer and logs the type and the fix")
    @ValueSource(strings = ["an unreadable key set", "an unexpected error"])
    fun failedCheck(
        case: String,
        output: CapturedOutput,
    ) {
        val failure = if (case == "an unreadable key set") {
            JwtException("made-up-cause")
        } else {
            IllegalStateException("made-up-cause")
        }

        filter(failure).doFilter(request, response, refuses)

        assertEquals(403, response.status)
        val type = failure.javaClass.simpleName
        assertTrue("The check of who calls failed: $type." in output.all, output.all)
        assertTrue("agent-runtime.caller-tokens.jwk-set-uri" in output.all, output.all)
        assertFalse("made-up-cause" in output.all, output.all)
        assertFalse("made-up-token" in output.all, output.all)
    }

    @Test
    fun `a token that is not valid is no failure of the check of who calls`(output: CapturedOutput) {
        filter(BadJwtException("made-up-cause")).doFilter(request, response, refuses)

        assertEquals(403, response.status)
        assertFalse("The check of who calls failed" in output.all, output.all)
    }
}
