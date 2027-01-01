package dev.kore.agentruntime.identity

import java.io.File
import java.net.http.HttpClient
import java.nio.file.Files
import java.security.cert.CertificateFactory
import org.junit.jupiter.api.Assertions.assertEquals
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
    fun `loads every certificate in the CA PEM into the trust store`() {
        val file = javaClass.getResource("/two-test-cas.pem")!!.path
        val expected =
            File(file).inputStream().use { CertificateFactory.getInstance("X.509").generateCertificates(it) }
                .map { it.encoded.toList() }
                .toSet()

        val trust = grantsTrustManager(file)

        assertEquals(2, expected.size)
        assertEquals(expected, trust.acceptedIssuers.map { it.encoded.toList() }.toSet())
    }

    @Test
    fun `refuses a CA file that holds no certificate and names the setting`() {
        val file = Files.createTempFile("empty-ca", ".pem")
        try {
            Files.writeString(file, "")
            val failure = assertThrows(IllegalStateException::class.java) { grantsHttpClient(file.toString()) }

            assertTrue("agent-runtime.grants.ca-file" in failure.message!!, failure.message)
            assertTrue(file.toString() in failure.message!!, failure.message)
        } finally {
            Files.deleteIfExists(file)
        }
    }

    @Test
    fun `names the CA setting when the CA file is not set or cannot be read`() {
        listOf("", "/nonexistent/grants-ca.pem").forEach { file ->
            val failure = assertThrows(IllegalStateException::class.java) { grantsHttpClient(file) }

            assertTrue("agent-runtime.grants.ca-file" in failure.message!!, failure.message)
        }
    }
}
