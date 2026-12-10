package dev.kore.bff.signin

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.core.Authentication
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository

internal class FlagGatedAuthorizedClients(
    private val noTokens: () -> Boolean,
    private val keeping: OAuth2AuthorizedClientRepository,
) : OAuth2AuthorizedClientRepository {
    override fun <T : OAuth2AuthorizedClient> loadAuthorizedClient(
        clientRegistrationId: String,
        principal: Authentication,
        request: HttpServletRequest,
    ): T? =
        if (noTokens()) null else keeping.loadAuthorizedClient(clientRegistrationId, principal, request)

    override fun saveAuthorizedClient(
        authorizedClient: OAuth2AuthorizedClient,
        principal: Authentication,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        if (!noTokens()) {
            keeping.saveAuthorizedClient(authorizedClient, principal, request, response)
        }
    }

    override fun removeAuthorizedClient(
        clientRegistrationId: String,
        principal: Authentication,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        keeping.removeAuthorizedClient(clientRegistrationId, principal, request, response)
    }
}
