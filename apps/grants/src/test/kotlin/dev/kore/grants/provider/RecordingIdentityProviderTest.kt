package dev.kore.grants.provider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class RecordingIdentityProviderTest {
    @Test
    fun `a grant call keeps its arguments`() {
        val provider = RecordingIdentityProvider()
        provider.grantScopes("client-a", "provider-a", "billing", setOf("read", "write"))
        assertEquals(
            listOf(
                ProviderCall(
                    operation = "grant",
                    caller = "client-a",
                    provider = "provider-a",
                    component = "billing",
                    scopes = setOf("read", "write"),
                ),
            ),
            provider.calls,
        )
    }

    @Test
    fun `a revoke call keeps its arguments`() {
        val provider = RecordingIdentityProvider()
        provider.revokeScopes("client-a", "provider-a", "billing")
        assertEquals(
            listOf(
                ProviderCall(
                    operation = "revoke",
                    caller = "client-a",
                    provider = "provider-a",
                    component = "billing",
                ),
            ),
            provider.calls,
        )
    }

    @Test
    fun `the calls keep their order`() {
        val provider = RecordingIdentityProvider()
        provider.grantScopes("client-a", "provider-a", "billing", setOf("read"))
        provider.revokeScopes("client-a", "provider-a", "billing")
        provider.grantScopes("client-b", "provider-a", "mail", setOf("send"))
        assertEquals(
            listOf("grant", "revoke", "grant"),
            provider.calls.map { it.operation },
        )
        assertEquals(
            listOf("client-a", "client-a", "client-b"),
            provider.calls.map { it.caller },
        )
    }
}
