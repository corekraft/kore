package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path

class GrantsCaTrustManagerTest {
    @TempDir
    lateinit var dir: Path

    @Test
    fun `names the Grants CA file when it has no CERTIFICATE block`() {
        val caFile = Files.writeString(dir.resolve("grants-ca.pem"), "not a certificate")
        val manager = GrantsCaTrustManager(caFile, GrantsCa.GRANTS) {}

        val failure = assertThrows(IllegalStateException::class.java) { manager.acceptedIssuers }

        assertEquals(
            "the Grants CA file has no CERTIFICATE block. Write the CA certificate into the file in PEM form.",
            failure.message,
        )
    }

    @Test
    fun `writes one line that names the Grants CA setting and the cause when its file goes bad after start`() {
        assertLineNamesSettingAndCause(GrantsCa.GRANTS)
    }

    @Test
    fun `writes one line that names the token CA setting and the cause when its file goes bad after start`() {
        assertLineNamesSettingAndCause(GrantsCa.REALM)
    }

    private fun assertLineNamesSettingAndCause(ca: GrantsCa) {
        val pki = TestPki(Files.createDirectories(dir.resolve(ca.name.lowercase())))
        val lines = mutableListOf<String>()
        val manager = GrantsCaTrustManager(pki.caFile, ca) { line -> lines.add(line) }
        assertTrue(manager.acceptedIssuers.isNotEmpty())
        Files.writeString(pki.caFile, "not a certificate")

        assertThrows(IllegalStateException::class.java) { manager.acceptedIssuers }

        assertEquals(1, lines.size, lines.toString())
        assertTrue(
            lines.single().startsWith("${ca.setting} names \"${pki.caFile}\", which cannot be used for a new connection: "),
            lines.single(),
        )
        assertTrue(lines.single().contains("the ${ca.purpose} file has no CERTIFICATE block"), lines.single())
    }
}
