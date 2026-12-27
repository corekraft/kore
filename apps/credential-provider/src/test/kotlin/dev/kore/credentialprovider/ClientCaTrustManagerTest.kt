package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.security.cert.CertificateException

class ClientCaTrustManagerTest {
    @TempDir
    lateinit var dir: Path

    @Test
    fun `names the client CA setting when the CA file does not parse, and writes no refusal line for it`() {
        val caFile = Files.writeString(dir.resolve("client-ca.pem"), "-----BEGIN CERTIFICATE-----\nQUFBQQ==\n-----END CERTIFICATE-----\n")
        val lines = mutableListOf<String>()
        val manager = ClientCaTrustManager(caFile) { lines += it }

        assertThrows(CertificateException::class.java) { manager.checkClientTrusted(null, "RSA") }

        assertTrue(lines.any { it.contains(ProviderSettings.CLIENT_CA) }, lines.toString())
        assertFalse(lines.any { it.startsWith("A client certificate was refused") }, lines.toString())
    }
}
