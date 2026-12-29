package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.net.InetSocketAddress
import java.nio.file.Files
import java.nio.file.Path

class GrantsCaTrustTest {
    @TempDir
    lateinit var dir: Path

    private val workerIdentity =
        """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":["payments"],""" +
            """"expiresAt":"2099-01-01T00:00:00Z","state":"active"}"""

    private fun pkiIn(name: String): TestPki = TestPki(Files.createDirectories(dir.resolve(name)))

    private fun settingsWith(caFile: Path?, port: Int, host: String = "localhost"): GrantsSettings =
        GrantsSettings(java.net.URI.create("https://$host:$port/"), null, caFile)

    @Test
    fun `reads the worker identity from a Grants server whose certificate the CA file signs`() {
        val pki = pkiIn("grants")
        val server = HttpsStandIn(pki.bundle, body = workerIdentity)
        try {
            val identity = settingsWith(pki.caFile, server.port).workerGrants().findBySandbox("alpha")!!

            assertEquals("worker-alpha", identity.workerIdentityId)
        } finally {
            server.close()
        }
    }

    @Test
    fun `refuses a Grants certificate of another CA, so only the CA file counts`() {
        val serverPki = pkiIn("server")
        val otherPki = pkiIn("other")
        val server = HttpsStandIn(serverPki.bundle, body = workerIdentity)
        try {
            val failure = assertThrows(GrantsFailure::class.java) {
                settingsWith(otherPki.caFile, server.port).workerGrants().findBySandbox("alpha")
            }

            assertTrue(failure.message.orEmpty().contains("trust check"), failure.message)
            assertTrue(failure.fix.orEmpty().contains("KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE"), failure.fix)
        } finally {
            server.close()
        }
    }

    @Test
    fun `refuses a Grants certificate that does not name the host, and accepts the same server under a name it names`() {
        val pki = pkiIn("grants")
        val server = HttpsStandIn(pki.bundle, bind = InetSocketAddress(0), body = workerIdentity)
        try {
            val failure = assertThrows(GrantsFailure::class.java) {
                settingsWith(pki.caFile, server.port, host = "127.0.0.2").workerGrants().findBySandbox("alpha")
            }
            assertTrue(failure.message.orEmpty().contains("trust check"), failure.message)

            val identity = settingsWith(pki.caFile, server.port, host = "localhost").workerGrants().findBySandbox("alpha")!!
            assertEquals("worker-alpha", identity.workerIdentityId)
        } finally {
            server.close()
        }
    }

    @Test
    fun `without the CA file, a Grants certificate of a private CA is refused as before, with no trust-check text`() {
        val pki = pkiIn("grants")
        val server = HttpsStandIn(pki.bundle, body = workerIdentity)
        try {
            val failure = assertThrows(GrantsFailure::class.java) {
                settingsWith(null, server.port).workerGrants().findBySandbox("alpha")
            }

            assertEquals("Grants could not be reached", failure.message)
        } finally {
            server.close()
        }
    }

    @Test
    fun `stops the start when the CA file cannot be read, and names the CA file setting`() {
        val settings = settingsWith(dir.resolve("missing-ca.pem"), port = 9)

        val failure = assertThrows(IllegalStateException::class.java) { grantsOf(settings) }

        assertTrue(failure.message.orEmpty().contains("CA file"), failure.message)
        assertTrue(failure.message.orEmpty().contains("KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE"), failure.message)
    }

    @Test
    fun `refuses a CA file that holds no certificate, and names the CA file setting as the fix`() {
        val caFile = Files.writeString(dir.resolve("ca.pem"), "not a certificate")

        val failure = assertThrows(GrantsFailure::class.java) { settingsWith(caFile, port = 9).workerGrants() }

        assertTrue(failure.fix.orEmpty().contains("KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE"), failure.fix)
    }
}
