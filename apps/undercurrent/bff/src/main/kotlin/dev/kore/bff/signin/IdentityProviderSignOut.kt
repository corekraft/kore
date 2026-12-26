package dev.kore.bff.signin

import java.io.IOException
import java.net.HttpURLConnection.HTTP_OK
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import org.slf4j.LoggerFactory
import org.springframework.context.annotation.Conditional
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository
import org.springframework.stereotype.Component

private const val END_SESSION_ENDPOINT = "end_session_endpoint"

private val ANSWER_WITHIN: Duration = Duration.ofSeconds(5)

private val LOG = LoggerFactory.getLogger(IdentityProviderSignOut::class.java)

@Component
@Conditional(SigninEnabledCondition::class)
class IdentityProviderSignOut(private val registrations: ClientRegistrationRepository) {
    private val http = HttpClient.newBuilder().connectTimeout(ANSWER_WITHIN).build()

    fun end(idToken: String): Boolean {
        val address =
            registrations
                .findByRegistrationId(SecurityConfiguration.REGISTRATION_ID)
                ?.providerDetails
                ?.configurationMetadata
                ?.get(END_SESSION_ENDPOINT) as? String
        if (address == null) {
            LOG.warn(
                "The identity provider names no {}, so the sign-in there stays. Check the " +
                    "discovery document at OIDC_ISSUER_URI.",
                END_SESSION_ENDPOINT,
            )
        }
        return address != null && post(URI.create(address), idToken)
    }

    private fun post(
        address: URI,
        idToken: String,
    ): Boolean {
        val request =
            HttpRequest.newBuilder(address)
                .timeout(ANSWER_WITHIN)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(
                    HttpRequest.BodyPublishers.ofString(
                        "id_token_hint=" + URLEncoder.encode(idToken, Charsets.UTF_8)
                    )
                )
                .build()
        return try {
            val status = http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode()
            if (status != HTTP_OK) {
                LOG.warn(
                    "The identity provider answered {} to the end of a sign-in. Read its log at " +
                        "the same time.",
                    status,
                )
            }
            status == HTTP_OK
        } catch (failure: IOException) {
            LOG.warn(
                "The identity provider did not answer the end of a sign-in. Check that the BFF " +
                    "reaches OIDC_ISSUER_URI.",
                failure,
            )
            false
        }
    }
}
