package dev.kore.bff.signin

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.springframework.security.core.Authentication
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository

class FlagGatedAuthorizedClientsTest {
    private val client: OAuth2AuthorizedClient = mock(OAuth2AuthorizedClient::class.java)
    private val principal: Authentication = mock(Authentication::class.java)
    private val request: HttpServletRequest = mock(HttpServletRequest::class.java)
    private val response: HttpServletResponse = mock(HttpServletResponse::class.java)
    private val keeping = RecordingRepository()

    private fun repository(noTokens: Boolean): FlagGatedAuthorizedClients =
        FlagGatedAuthorizedClients(noTokens = { noTokens }, keeping = keeping)

    @Test
    fun `with the flag off a saved client is handed to the repository that keeps it`() {
        repository(noTokens = false).saveAuthorizedClient(client, principal, request, response)
        assertEquals(1, keeping.saved.size)
        assertSame(client, keeping.saved.single())
    }

    @Test
    fun `with the flag off a loaded client comes from the repository that keeps it`() {
        keeping.loadResult = client
        val loaded = repository(noTokens = false)
            .loadAuthorizedClient<OAuth2AuthorizedClient>(REGISTRATION_ID, principal, request)
        assertSame(client, loaded)
    }

    @Test
    fun `with the flag on a saved client is not handed on, so no token is kept`() {
        repository(noTokens = true).saveAuthorizedClient(client, principal, request, response)
        assertTrue(keeping.saved.isEmpty(), "a saved client reached the repository that keeps it")
    }

    @Test
    fun `with the flag on a load answers null even when the repository holds a client`() {
        keeping.loadResult = client
        val loaded = repository(noTokens = true)
            .loadAuthorizedClient<OAuth2AuthorizedClient>(REGISTRATION_ID, principal, request)
        assertNull(loaded)
    }

    @Test
    fun `with the flag on a removal still clears the client the repository holds`() {
        repository(noTokens = true).removeAuthorizedClient(REGISTRATION_ID, principal, request, response)
        assertEquals(listOf(REGISTRATION_ID), keeping.removed)
    }

    private companion object {
        const val REGISTRATION_ID = "golden-path"
    }

    private class RecordingRepository : OAuth2AuthorizedClientRepository {
        val saved = mutableListOf<OAuth2AuthorizedClient>()
        val removed = mutableListOf<String>()
        var loadResult: OAuth2AuthorizedClient? = null

        @Suppress("UNCHECKED_CAST")
        override fun <T : OAuth2AuthorizedClient> loadAuthorizedClient(
            clientRegistrationId: String,
            principal: Authentication,
            request: HttpServletRequest,
        ): T? = loadResult as T?

        override fun saveAuthorizedClient(
            authorizedClient: OAuth2AuthorizedClient,
            principal: Authentication,
            request: HttpServletRequest,
            response: HttpServletResponse,
        ) {
            saved += authorizedClient
        }

        override fun removeAuthorizedClient(
            clientRegistrationId: String,
            principal: Authentication,
            request: HttpServletRequest,
            response: HttpServletResponse,
        ) {
            removed += clientRegistrationId
        }
    }
}
