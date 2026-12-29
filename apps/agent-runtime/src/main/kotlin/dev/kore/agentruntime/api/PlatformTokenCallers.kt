package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.access.PersonValues
import jakarta.servlet.http.HttpServletRequest
import java.net.SocketTimeoutException
import java.net.http.HttpTimeoutException
import java.time.Duration
import org.slf4j.LoggerFactory
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.web.client.RestTemplate

private const val AUDIENCE = "agent-runtime"
private const val BEARER = "Bearer "
private const val NO_TOKEN = "The call has no token. Send the header Authorization: Bearer <token>, " +
    "with a token of the realm platform for the audience $AUDIENCE."
private const val NOT_VALID = "The token is not valid for agent-runtime: its signature, issuer, audience " +
    "or expiry fails. Ask the realm platform for a new token for the audience $AUDIENCE."
private const val NO_KEY_SET = "The service could not read the key set of the realm, " +
    "so it cannot check the token. Send the call again. If it fails again, ask the owner of agent-runtime."
private const val NO_KEY_SET_IN_TIME = "The service could not read the key set of the realm in time, " +
    "so it cannot check the token. Send the call again. If it fails again, ask the owner of agent-runtime."
private val CONNECT_LIMIT: Duration = Duration.ofSeconds(2)
private val READ_LIMIT: Duration = Duration.ofSeconds(3)

private const val SUBORG_ON_PERSON = "The token of a person holds no claim kore_suborg, and this one does. " +
    "Ask identity-lead to remove the claim from the client of the person."
private const val NOT_THE_PERSON = "This person has no right on an agent sandbox. Sign in as the person that " +
    "agent-runtime admits, or ask the owner of agent-runtime to set that person."

class PlatformTokenCallers(
    private val decoder: JwtDecoder,
    private val person: PersonValues = PersonValues(),
    private val admitPerson: () -> Unit = {},
    private val keySetLimits: Boolean = false,
) : CallerResolver {
    private val log = LoggerFactory.getLogger(PlatformTokenCallers::class.java)
    private val audit = LoggerFactory.getLogger("dev.kore.agentruntime.audit")

    override fun resolve(request: HttpServletRequest): Caller {
        val token = bearer(request) ?: throw CallerUnknown(NO_TOKEN)
        val jwt = decode(token)
        if (jwt.isOfThePersonClient()) throw refused(request, "not-a-read-call", PersonNotAllowed())
        val caller = Caller(jwt.required("azp"), jwt.required("kore_suborg"), emptySet())
        val session = jwt.claims["kore_session"] ?: "none"
        val call = "${request.method} ${request.requestURI}"
        audit.info("caller={} suborg={} session={} call={}", caller.id, caller.suborg, session, call)
        return caller
    }

    override fun isPerson(request: HttpServletRequest): Boolean {
        val jwt = bearer(request)?.let(::validOrNull) ?: return false
        if (!jwt.isOfThePersonClient()) return false
        if (jwt.claims["kore_suborg"] != null) {
            throw refused(request, "kore_suborg", PersonRefused(SUBORG_ON_PERSON))
        }
        if (person.subject.isEmpty() || jwt.subject != person.subject) {
            throw refused(request, "not-the-person", PersonRefused(NOT_THE_PERSON))
        }
        runCatching(admitPerson).onFailure { refused(request, "caller-check-off", it) }.getOrThrow()
        audit.info("caller=person call={} {}", request.method, request.requestURI)
        return true
    }

    override fun isFromPersonClient(request: HttpServletRequest): Boolean {
        val token = bearer(request)?.takeIf { person.clientId.isNotBlank() } ?: return false
        return try {
            decoder.decode(token).isOfThePersonClient()
        } catch (refused: BadJwtException) {
            false
        }
    }

    private fun <T : Throwable> refused(request: HttpServletRequest, cause: String, refusal: T): T {
        request.nameRefusal(cause)
        return refusal
    }

    private fun bearer(request: HttpServletRequest): String? = request.getHeader("Authorization")
        ?.takeIf { it.startsWith(BEARER) }?.removePrefix(BEARER)?.takeIf { it.isNotBlank() }

    private fun Jwt.isOfThePersonClient() = person.clientId.isNotBlank() && claims["azp"] == person.clientId

    private fun validOrNull(token: String): Jwt? = try {
        decoder.decode(token)
    } catch (refused: JwtException) {
        null
    }

    private fun decode(token: String): Jwt = try {
        decoder.decode(token)
    } catch (refused: BadJwtException) {
        throw CallerUnknown(NOT_VALID)
    } catch (unreadable: JwtException) {
        log.warn(
            "Could not read the key set of the realm. Check that the service reaches " +
                "agent-runtime.caller-tokens.jwk-set-uri.",
            unreadable,
        )
        if (keySetLimits && unreadable.hitsTimeLimit()) throw KeySetTimeout(NO_KEY_SET_IN_TIME)
        throw CallerUnknown(NO_KEY_SET, retry = true)
    }

    private fun Throwable.hitsTimeLimit(): Boolean = generateSequence(this) { it.cause }
        .any { it is SocketTimeoutException || it is HttpTimeoutException }

    private fun Jwt.required(claim: String): String =
        (claims[claim] as? String)?.takeIf { it.isNotBlank() } ?: throw CallerUnknown(
            "The token has no claim $claim. " +
                "Ask identity-lead to add the claim to the client of this caller in the realm platform.",
        )

    companion object {
        fun of(
            issuer: String,
            jwkSetUri: String,
            person: PersonValues,
            keySetLimits: Boolean,
            admitPerson: () -> Unit,
        ): PlatformTokenCallers {
            val audienceAndExpiry = OAuth2TokenValidator<Jwt> { jwt ->
                val valid = AUDIENCE in jwt.audience.orEmpty() && jwt.expiresAt != null
                val failure = OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token"))
                if (valid) OAuth2TokenValidatorResult.success() else failure
            }
            val builder = NimbusJwtDecoder.withJwkSetUri(jwkSetUri)
            val decoder = (if (keySetLimits) builder.restOperations(RestTemplate(timedRequests())) else builder)
                .build()
            decoder.setJwtValidator(
                DelegatingOAuth2TokenValidator(JwtValidators.createDefaultWithIssuer(issuer), audienceAndExpiry),
            )
            return PlatformTokenCallers(decoder, person, admitPerson, keySetLimits)
        }

        private fun timedRequests() = SimpleClientHttpRequestFactory().apply {
            setConnectTimeout(CONNECT_LIMIT)
            setReadTimeout(READ_LIMIT)
        }
    }
}
