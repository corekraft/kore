package dev.kore.agentruntime.api

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.web.filter.OncePerRequestFilter

private const val CAUSE = "dev.kore.agentruntime.api.refusalCause"
private const val REFUSED = "caller=person refused call={} {} cause={}"

internal fun HttpServletRequest.nameRefusal(cause: String) {
    if (getAttribute(CAUSE) == null) setAttribute(CAUSE, cause)
}

class PersonRefusalAudit(private val callers: CallerResolver) : OncePerRequestFilter() {
    private val audit = LoggerFactory.getLogger("dev.kore.agentruntime.audit")
    private val log = LoggerFactory.getLogger(PersonRefusalAudit::class.java)

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        filterChain: FilterChain,
    ) {
        val person = try {
            callers.isFromPersonClient(request)
        } catch (unreadable: JwtException) {
            log.warn(
                "The check of who calls failed: {}. The call goes on, and a refusal of it has no audit line. " +
                    "Check that the service reaches agent-runtime.caller-tokens.jwk-set-uri, which serves the key " +
                    "set of the realm.",
                unreadable.javaClass.simpleName,
            )
            false
        }
        runCatching { filterChain.doFilter(request, response) }
            .onFailure { if (person) record(request, HttpServletResponse.SC_INTERNAL_SERVER_ERROR) }
            .getOrThrow()
        if (person && response.status >= HttpServletResponse.SC_BAD_REQUEST) record(request, response.status)
    }

    private fun record(
        request: HttpServletRequest,
        status: Int,
    ) {
        val cause = request.getAttribute(CAUSE) ?: "HTTP_$status"
        runCatching { audit.info(REFUSED, request.method, request.requestURI, cause) }
            .onFailure {
                log.warn(
                    "The audit line of a refused call of the person is not written: {}. " +
                        "Check the log setup of agent-runtime: set the logger dev.kore.agentruntime.audit to INFO.",
                    it.javaClass.simpleName,
                )
            }
    }
}
