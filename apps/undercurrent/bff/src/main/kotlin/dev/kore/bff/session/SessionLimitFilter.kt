package dev.kore.bff.session

import dev.kore.bff.flags.FlagStates
import dev.kore.bff.signin.RoutePolicy
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import java.time.Duration
import java.time.Instant
import org.slf4j.LoggerFactory
import org.springframework.http.HttpMethod
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest
import org.springframework.security.oauth2.core.oidc.user.OidcUser
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher
import org.springframework.web.filter.OncePerRequestFilter

const val SESSION_END_FLAG = "undercurrent.session-end"

val SESSION_LIMIT: Duration = Duration.ofHours(8)

private val CLOCK_DIFFERENCE: Duration = Duration.ofMinutes(1)

private const val MAX_AGE = "max_age"

private val LOG = LoggerFactory.getLogger(SessionLimitFilter::class.java)

fun askForRecentSignIn(
    flags: FlagStates,
    request: OAuth2AuthorizationRequest.Builder,
) {
    if (SESSION_END_FLAG !in flags.onNames()) return
    val seconds = SESSION_LIMIT.minus(CLOCK_DIFFERENCE).seconds.toString()
    request.additionalParameters { it[MAX_AGE] = seconds }
}

class SessionLimitFilter(
    private val flags: FlagStates,
    private val now: () -> Instant,
) : OncePerRequestFilter() {
    private val publicReads =
        RoutePolicy.publicPatterns.map {
            PathPatternRequestMatcher.pathPattern(HttpMethod.GET, it)
        }

    override fun shouldNotFilter(request: HttpServletRequest): Boolean = publicReads.any {
        it.matches(request)
    }

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        if (SESSION_END_FLAG in flags.onNames()) endOverdueSession(request)
        chain.doFilter(request, response)
    }

    private fun endOverdueSession(request: HttpServletRequest) {
        val session = request.getSession(false)
        val authentication = SecurityContextHolder.getContext().authentication
        if (session != null && authentication != null && isOverdue(authentication.principal)) {
            session.invalidate()
            SecurityContextHolder.clearContext()
        }
    }

    private fun isOverdue(principal: Any?): Boolean {
        val signedInAt: Instant? = (principal as? OidcUser)?.authenticatedAt
        if (signedInAt == null) {
            LOG.warn(
                "A signed-in session has no auth_time claim, so it ends now. Give the Keycloak " +
                    "client of this service the client scope `basic`, which adds the claim."
            )
        }
        return signedInAt == null || !now().isBefore(signedInAt.plus(SESSION_LIMIT))
    }
}
