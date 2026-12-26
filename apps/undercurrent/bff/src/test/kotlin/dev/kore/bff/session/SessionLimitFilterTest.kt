package dev.kore.bff.session

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.nulls.shouldNotBeNull
import io.kotest.matchers.shouldBe
import jakarta.servlet.http.HttpSession
import java.time.Duration
import java.time.Instant
import java.util.UUID
import org.springframework.mock.web.MockFilterChain
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest
import org.springframework.security.oauth2.core.oidc.OidcIdToken
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser

private val SIGNED_IN_AT: Instant = Instant.parse("2026-01-05T08:00:00Z")
private val ACTIVE_EVERY: Duration = Duration.ofMinutes(10)

private fun signedIn(authenticatedAt: Instant?) {
    val claims = mutableMapOf<String, Any>("sub" to "probe-subject")
    if (authenticatedAt != null) claims["auth_time"] = authenticatedAt
    val token =
        OidcIdToken(
            UUID.randomUUID().toString(),
            SIGNED_IN_AT,
            SIGNED_IN_AT.plusSeconds(300),
            claims,
        )
    val authorities = listOf(SimpleGrantedAuthority("ROLE_USER"))
    val user = DefaultOidcUser(authorities, token)
    SecurityContextHolder.setContext(
        SecurityContextImpl(OAuth2AuthenticationToken(user, authorities, "golden-path"))
    )
}

private class CountingRequest(
    method: String,
    path: String,
) : MockHttpServletRequest(method, path) {
    var sessionReads = 0

    override fun getSession(create: Boolean): HttpSession? {
        sessionReads += 1
        return super.getSession(create)
    }
}

private class Visit(
    var now: Instant,
    flags: String = """{"undercurrent.session-end":true}""",
) {
    private val filter = SessionLimitFilter(FlagStates(readStateFile = { flags })) { now }

    fun request(
        session: MockHttpSession?,
        method: String = "GET",
        path: String = "/api/whoami",
    ): CountingRequest {
        val request = CountingRequest(method, path)
        if (session != null) request.setSession(session)
        val chain = MockFilterChain()
        filter.doFilter(request, MockHttpServletResponse(), chain)
        chain.request.shouldNotBeNull()
        return request
    }
}

private fun signInParameters(flags: String): Map<String, Any> {
    val request =
        OAuth2AuthorizationRequest.authorizationCode()
            .authorizationUri("http://127.0.0.1/authorize")
            .clientId("golden-path")
    askForRecentSignIn(FlagStates(readStateFile = { flags }), request)
    return request.build().additionalParameters
}

class SessionLimitFilterTest :
    DescribeSpec({
        afterEach { SecurityContextHolder.clearContext() }

        describe("a session with the session end flag on") {
            it("stays while it is active and ends eight hours after the sign-in") {
                val visit = Visit(SIGNED_IN_AT)
                val session = MockHttpSession()
                signedIn(SIGNED_IN_AT)

                while (visit.now < SIGNED_IN_AT.plus(Duration.ofHours(8))) {
                    visit.request(session)
                    session.isInvalid shouldBe false
                    visit.now = visit.now.plus(ACTIVE_EVERY)
                }
                visit.request(session)

                session.isInvalid shouldBe true
                SecurityContextHolder.getContext().authentication.shouldBeNull()
            }

            it("counts from the sign-in at the identity provider, not from its own start") {
                val visit = Visit(SIGNED_IN_AT.plus(Duration.ofHours(8)))
                val session = MockHttpSession()
                signedIn(SIGNED_IN_AT)

                visit.request(session)

                session.isInvalid shouldBe true
            }

            it("keeps the same end when the session gets a new id") {
                val visit = Visit(SIGNED_IN_AT.plus(Duration.ofHours(7)))
                val session = MockHttpSession()
                signedIn(SIGNED_IN_AT)
                val request = visit.request(session)

                request.changeSessionId()
                session.isInvalid shouldBe false
                visit.now = SIGNED_IN_AT.plus(Duration.ofHours(8))
                visit.request(session)

                session.isInvalid shouldBe true
            }

            it("ends at once when the sign-in carries no time of authentication") {
                val session = MockHttpSession()
                signedIn(authenticatedAt = null)

                Visit(SIGNED_IN_AT).request(session)

                session.isInvalid shouldBe true
            }

            it("leaves a session that holds no signed-in person") {
                val session = MockHttpSession()

                Visit(SIGNED_IN_AT.plus(Duration.ofDays(1))).request(session)

                session.isInvalid shouldBe false
            }

            it("leaves the session unread on a read that anyone may make, so it can idle out") {
                signedIn(SIGNED_IN_AT)

                for (path in listOf("/api/tiles", "/api/events")) {
                    val request = Visit(SIGNED_IN_AT).request(MockHttpSession(), path = path)

                    request.sessionReads shouldBe 0
                }
            }

            it("ends an overdue session on a write to a route that anyone may read") {
                val session = MockHttpSession()
                signedIn(SIGNED_IN_AT)

                Visit(SIGNED_IN_AT.plus(Duration.ofHours(8)))
                    .request(session, method = "POST", path = "/api/tiles")

                session.isInvalid shouldBe true
            }

            it("makes no session for a request that has none") {
                signedIn(SIGNED_IN_AT)

                val request = Visit(SIGNED_IN_AT.plus(Duration.ofDays(1))).request(null)

                request.getSession(false).shouldBeNull()
            }
        }

        describe("a session with the session end flag off") {
            it("stays, however long ago the sign-in was") {
                val session = MockHttpSession()
                signedIn(SIGNED_IN_AT)

                Visit(SIGNED_IN_AT.plus(Duration.ofDays(30)), flags = "{}").request(session)

                session.isInvalid shouldBe false
                SecurityContextHolder.getContext().authentication.shouldNotBeNull()
            }
        }

        describe("the sign-in request") {
            it("asks for a sign-in no older than the limit while the session end flag is on") {
                signInParameters("""{"undercurrent.session-end":true}""") shouldBe
                    mapOf("max_age" to "28740")
            }

            it("asks for no maximum age while the session end flag is off") {
                signInParameters("{}") shouldBe emptyMap()
            }
        }
    })
