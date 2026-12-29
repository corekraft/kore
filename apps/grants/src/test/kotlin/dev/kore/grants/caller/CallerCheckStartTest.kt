package dev.kore.grants.caller

import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private const val ISSUER = "https://keycloak.example/realms/platform"
private const val KEY_SET = "https://keycloak.example/realms/platform/protocol/openid-connect/certs"

class CallerCheckStartTest {
    private val complete = CallerTokenSettings(issuer = ISSUER, jwkSetUri = KEY_SET)

    private fun refusal(enabled: Boolean, settings: CallerTokenSettings, flagsOn: List<String> = emptyList()): String =
        assertThrows(IllegalArgumentException::class.java) {
            requireCallerCheckStart(enabled, settings, flagsOn)
        }.message.orEmpty()

    @Test
    fun `grants starts with the check off and no grants flag on`() {
        requireCallerCheckStart(enabled = false, settings = CallerTokenSettings(), flagsOn = emptyList())
    }

    @Test
    fun `grants refuses to start with the worker identity flag on and the check off, and names both`() {
        val message = refusal(enabled = false, settings = complete, flagsOn = listOf("grants.worker-identity.enabled"))

        assertTrue(message.contains("grants.worker-identity.enabled"), message)
        assertTrue(message.contains("grants.caller-check.enabled"), message)
    }

    @Test
    fun `grants refuses to start with the expiry flag on and the check off, and names both`() {
        val message = refusal(enabled = false, settings = complete, flagsOn = listOf("grants.expiry.enabled"))

        assertTrue(message.contains("grants.expiry.enabled"), message)
        assertTrue(message.contains("grants.caller-check.enabled"), message)
    }

    @Test
    fun `grants refuses to start with two grants flags on and the check off, and names each flag`() {
        val message = refusal(
            enabled = false,
            settings = complete,
            flagsOn = listOf("grants.worker-identity.enabled", "grants.expiry.enabled"),
        )

        assertTrue(message.contains("grants.worker-identity.enabled, grants.expiry.enabled"), message)
    }

    @Test
    fun `grants refuses to start with the check on and an empty issuer, and names the setting`() {
        val message = refusal(enabled = true, settings = complete.copy(issuer = " "))

        assertTrue(message.contains("grants.caller-tokens.issuer"), message)
    }

    @Test
    fun `grants refuses to start with the check on and an empty key set address, and names the setting`() {
        val message = refusal(enabled = true, settings = complete.copy(jwkSetUri = ""))

        assertTrue(message.contains("grants.caller-tokens.jwk-set-uri"), message)
    }

    @Test
    fun `grants starts with the check on and both settings set`() {
        requireCallerCheckStart(enabled = true, settings = complete, flagsOn = listOf("grants.expiry.enabled"))
    }
}
