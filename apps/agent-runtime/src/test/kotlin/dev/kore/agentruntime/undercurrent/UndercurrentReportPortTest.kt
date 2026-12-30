package dev.kore.agentruntime.undercurrent

import java.net.http.HttpClient
import java.net.http.HttpResponse
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`

class UndercurrentReportPortTest {
    private val report = SandboxReport(
        observedAt = Instant.parse("2026-12-28T09:00:00Z"),
        product = "undercurrent",
        lane = "agent-runtime-sandbox-reports",
        sandbox = "sbx-7f3a",
        state = ReportState.WAITING,
        workLink = "https://github.com/corekraft/kore/issues/9381",
    )

    private fun failureOf(status: Int): String {
        @Suppress("UNCHECKED_CAST")
        val response = mock(HttpResponse::class.java) as HttpResponse<Void>
        `when`(response.statusCode()).thenReturn(status)
        val client = mock(HttpClient::class.java)
        `when`(client.send(any(), any<HttpResponse.BodyHandler<Void>>())).thenReturn(response)
        val port = UndercurrentReportPort(
            baseUrl = "https://undercurrent.example",
            tokenFile = "/nonexistent/token",
            client = client,
            readTokenFile = { "made-up-token" },
        )
        return (port.send(report) as ReportAnswer.Failed).cause
    }

    @Test
    fun `a 404 names the registration flag and the base setting`() {
        val cause = failureOf(404)

        assertTrue("undercurrent.registration" in cause, cause)
        assertTrue("agent-runtime.undercurrent.base" in cause, cause)
    }

    @Test
    fun `a 422 names the cockpit-sandboxes flag and where the refusal is read`() {
        val cause = failureOf(422)

        assertTrue("undercurrent.cockpit-sandboxes" in cause, cause)
        assertTrue("Undercurrent log" in cause, cause)
    }
}
