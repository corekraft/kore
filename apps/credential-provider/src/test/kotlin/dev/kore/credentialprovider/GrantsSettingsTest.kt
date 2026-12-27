package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.file.Path

class GrantsSettingsTest {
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
    fun `refuses an address with no http or https scheme`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to "credential-grants:8080"))
        }

        assertEquals(true, failure.message!!.startsWith("KORE_CREDENTIAL_PROVIDER_GRANTS_URL is \"credential-grants:8080\""))
    }

    @Test
    fun `refuses a plain http address, and names the variable and an https address to set`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to "http://credential-grants:8080"))
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertTrue(failure.message!!.contains("plain http"), failure.message)
        assertTrue(failure.message!!.contains("https://"), failure.message)
    }
}
