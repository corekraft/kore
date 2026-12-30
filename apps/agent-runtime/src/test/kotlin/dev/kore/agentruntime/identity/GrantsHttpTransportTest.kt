package dev.kore.agentruntime.identity

import java.net.http.HttpClient
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock

class GrantsHttpTransportTest {
    private val grantsCaSetting = "agent-runtime.grants.ca-file"

    private fun resource(name: String): String = javaClass.getResource("/$name")!!.path

    @Test
    fun `refuses a base address that is not https, and names the setting`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            HttpGrantsTransport("http://grants.example", mock(HttpClient::class.java))
        }

        assertTrue("https" in failure.message!!, failure.message)
        assertTrue("agent-runtime.grants.base-url" in failure.message!!, failure.message)
    }

    @Test
    fun `names the setting of the CA file when the file is not set, cannot be read or holds no certificate`() {
        listOf("", "/nonexistent/grants-ca.pem", "/dev/null").forEach { file ->
            val failure = assertThrows(IllegalStateException::class.java) { grantsHttpClient(file, grantsCaSetting) }

            assertTrue(grantsCaSetting in failure.message!!, failure.message)
        }
    }

    @Test
    fun `a realm CA file that is not set names the realm setting, not the Grants one`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            grantsHttpClient("", "agent-runtime.grants.realm-ca-file")
        }

        assertTrue("agent-runtime.grants.realm-ca-file" in failure.message!!, failure.message)
    }

    @Test
    fun `a file with two certificates loads both`() {
        val certificates = readCertificates(resource("two-test-cas.pem"), grantsCaSetting)

        assertEquals(
            listOf("CN=made-up-grants-ca", "CN=made-up-realm-ca"),
            certificates.map { it.subjectX500Principal.name },
        )
    }
}
