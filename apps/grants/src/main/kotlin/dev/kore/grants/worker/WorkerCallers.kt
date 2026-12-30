package dev.kore.grants.worker

import dev.kore.grants.caller.CALLER_AUDIENCE
import dev.kore.grants.caller.callerTokenDecoder
import org.slf4j.LoggerFactory
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidationException

private const val BEARER = "Bearer "

data class WorkerCaller(override val azp: String, val suborg: String) : WorkerClient

class WorkerCallers(
    private val decoder: JwtDecoder,
    private val log: (String, Throwable) -> Unit = { message, cause -> logger.warn(message, cause) },
) {
    fun resolve(authorization: String?): WorkerCaller {
        val jwt = verify(authorization)
        return WorkerCaller(azp = jwt.required("azp"), suborg = jwt.required("kore_suborg"))
    }

    fun resolveReader(authorization: String?): WorkerReader {
        val jwt = verify(authorization)
        return WorkerReader(azp = jwt.required("azp"))
    }

    private fun verify(authorization: String?): Jwt {
        val token = authorization?.takeIf { it.startsWith(BEARER) }?.removePrefix(BEARER)?.takeIf { it.isNotBlank() }
            ?: throw refusal("The call has no token. Send the header `Authorization: Bearer <token>`, with a token of the realm platform.")
        return try {
            decoder.decode(token)
        } catch (invalid: BadJwtException) {
            throw invalidToken()
        } catch (invalid: JwtValidationException) {
            throw invalidToken()
        } catch (unreachable: JwtException) {
            log(
                "Grants could not read the key set of the realm to check a token. " +
                    "Check that Grants reaches grants.caller-tokens.jwk-set-uri.",
                unreachable,
            )
            throw WorkerIdentityRefused(
                RefusalCode.KEY_SET_UNREACHABLE,
                "Grants could not read the key set of the realm, so it cannot check the token.",
            )
        }
    }

    private fun Jwt.required(claim: String): String =
        (claims[claim] as? String)?.takeIf { it.isNotBlank() }
            ?: throw refusal("The token has no claim `$claim`, so Grants cannot tell who the caller is. Send a token whose client carries it.")

    private fun refusal(detail: String) = WorkerIdentityRefused(RefusalCode.NO_VALID_TOKEN, detail)

    private fun invalidToken() =
        refusal("The token is not valid for Grants: its signature, issuer, audience `$CALLER_AUDIENCE` or expiry fails. Send a token of the realm platform for the audience `$CALLER_AUDIENCE`.")

    companion object {
        private val logger = LoggerFactory.getLogger(WorkerCallers::class.java)

        fun of(issuer: String, jwkSetUri: String): WorkerCallers = WorkerCallers(callerTokenDecoder(issuer, jwkSetUri))
    }
}
