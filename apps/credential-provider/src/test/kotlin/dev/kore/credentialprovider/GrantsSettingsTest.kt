package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path

class GrantsSettingsTest {
    @TempDir
    lateinit var dir: Path
    @Test
    fun `reads the address of Grants and the token file from the environment`() {
        val settings = GrantsSettings.from(
            mapOf(
                GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
                GrantsSettings.TOKEN_FILE to "/run/grants/token",
            ),
        )

        assertEquals(java.net.URI.create("https://credential-grants.kore-credential-provider.svc:8080"), settings.url)
        assertEquals(Path.of("/run/grants/token"), settings.tokenFile)
    }

    @Test
    fun `keeps the settings of main when the CA file setting is empty`() {
        val base = mapOf(
            GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
            GrantsSettings.TOKEN_FILE to "/run/grants/token",
        )

        assertEquals(GrantsSettings.from(base), GrantsSettings.from(base + (GrantsSettings.CA_FILE to "")))
    }

    @Test
    fun `refuses to start when the CA file does not exist, names the path and keeps the token out of the failure`() {
        val token = "token-${java.util.UUID.randomUUID()}"
        val tokenFile = Files.writeString(dir.resolve("token"), token)
        val missing = dir.resolve("no-such-grants-ca.pem")
        val settings = GrantsSettings.from(
            mapOf(
                GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
                GrantsSettings.TOKEN_FILE to tokenFile.toString(),
                GrantsSettings.CA_FILE to missing.toString(),
            ),
        )

        val failure = assertThrows(IllegalStateException::class.java) { settings.workerGrants() }

        assertTrue(failure.message!!.contains(missing.toString()), failure.message)
        assertTrue(failure.message!!.contains(GrantsSettings.CA_FILE), failure.message)
        assertFalse(failure.message!!.contains(token), failure.message)
    }

    @Test
    fun `has no token file when the environment names none`() {
        val settings = GrantsSettings.from(mapOf(GrantsSettings.URL to "https://credential-grants:8080"))

        assertNull(settings.tokenFile)
    }

    @Test
    fun `refuses a missing address and names the variable to set`() {
        val failure = assertThrows(IllegalArgumentException::class.java) { GrantsSettings.from(emptyMap()) }

        assertEquals(
            "KORE_CREDENTIAL_PROVIDER_GRANTS_URL is not set. Set it to the address of Grants, such as https://credential-grants.kore-credential-provider.svc:8080.",
            failure.message,
        )
    }

    @Test
    fun `refuses an address with no http or https scheme, and names the variable without repeating the address`() {
        val value = "grants.example:9123"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to value))
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertFalse(failure.message!!.contains(value), failure.message)
    }

    @Test
    fun `refuses a plain http address, and names the variable and an https address to set, without repeating the address`() {
        val value = "http://grants.example:9123"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to value))
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertTrue(failure.message!!.contains("plain http"), failure.message)
        assertTrue(failure.message!!.contains("https://"), failure.message)
        assertFalse(failure.message!!.contains(value), failure.message)
    }

    @Test
    fun `refuses an address that does not parse, and keeps the parse failure and the value out of the error`() {
        val value = "https://grants with space:9123"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to value))
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertFalse(failure.message!!.contains("grants with space"), failure.message)
        assertNull(failure.cause)
    }

    @Test
    fun `refuses an address with user information, and names the variable without repeating the user or the password`() {
        val user = "fake-" + "user"
        val password = "not-a-real-" + "password"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to "https://$user:$password@grants.example:9123"))
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertTrue(failure.message!!.contains("user information"), failure.message)
        assertFalse(failure.message!!.contains(password), failure.message)
        assertFalse(failure.message!!.contains(user), failure.message)
    }
}
