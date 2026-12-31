package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.security.cert.CertificateException

class GrantsCaTrustManagerTest {
    @TempDir
    lateinit var dir: Path

    @Test
    fun `refuses a certificate of the CA file for another host name without an engine`() {
        val pki = TestPki(Files.createDirectories(dir.resolve("grants-ca")))
        val manager = GrantsCaTrustManager(pki.caFile, "other-host.example")

        assertThrows(CertificateException::class.java) {
            manager.checkServerTrusted(arrayOf(pki.serverCert), "RSA")
        }
    }

    @Test
    fun `names the Grants CA file when it has no CERTIFICATE block`() {
        val caFile = Files.writeString(dir.resolve("grants-ca.pem"), "not a certificate")
        val manager = GrantsCaTrustManager(caFile, "localhost")

        val failure = assertThrows(IllegalStateException::class.java) { manager.acceptedIssuers }

        assertEquals(
            "the Grants CA file has no CERTIFICATE block. Write the CA certificate into the file in PEM form.",
            failure.message,
        )
    }
}
