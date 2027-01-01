package dev.kore.agentruntime.identity

import java.net.http.HttpClient
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock

class GrantsHttpTransportTest {
    @Test
    fun `refuses a base address that is not https, and names the setting`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            HttpGrantsTransport("http://grants.example", mock(HttpClient::class.java))
        }

        assertTrue("https" in failure.message!!, failure.message)
        assertTrue("agent-runtime.grants.base-url" in failure.message!!, failure.message)
    }

    @Test
    fun `names the CA setting when the CA file is not set or cannot be read`() {
        listOf("", "/nonexistent/grants-ca.pem").forEach { file ->
            val failure = assertThrows(IllegalStateException::class.java) { grantsHttpClient(file) }

            assertTrue("agent-runtime.grants.ca-file" in failure.message!!, failure.message)
        }
    }
}
