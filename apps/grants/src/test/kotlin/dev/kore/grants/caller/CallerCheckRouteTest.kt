package dev.kore.grants.caller

import dev.kore.grants.api.ApiErrors
import dev.kore.grants.api.DecisionsController
import dev.kore.grants.api.GrantRequestsController
import dev.kore.grants.api.PoliciesController
import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.provider.RecordingIdentityProvider
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.InMemoryGrantStore
import dev.kore.grants.service.RecordingNoticeSink
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.util.AntPathMatcher
import java.time.Clock
import java.time.Instant

private val NOW: Instant = Instant.parse("2026-12-28T10:00:00Z")
private const val WORKLOAD_TOKEN = "token-agent-7"
private const val FORGED_TOKEN = "token-forged"
private const val KEY_SET_DOWN_TOKEN = "token-key-set-down"
private const val PROVIDER_PATH = "/api/v1/approval-policies/provider-a/service-b"
private const val WORKER_IDENTITIES = "/api/v1/worker-identities"

private val NINE_ROUTES: List<Pair<HttpMethod, String>> = listOf(
    HttpMethod.POST to "/api/v1/grant-requests",
    HttpMethod.GET to "/api/v1/grant-requests",
    HttpMethod.GET to "/api/v1/grant-requests/gr-1",
    HttpMethod.DELETE to "/api/v1/grant-requests/gr-1",
    HttpMethod.POST to "/api/v1/grant-requests/gr-1/decision",
    HttpMethod.GET to "/api/v1/grants",
    HttpMethod.POST to "/api/v1/grants/gr-1/revoke",
    HttpMethod.GET to PROVIDER_PATH,
    HttpMethod.PUT to PROVIDER_PATH,
)

class CallerCheckRouteTest {
    private val workload: Jwt = Jwt.withTokenValue(WORKLOAD_TOKEN)
        .header("alg", "RS256")
        .subject(WORKLOAD_TOKEN)
        .issuedAt(NOW.minusSeconds(10))
        .expiresAt(NOW.plusSeconds(300))
        .claim("azp", "agent-7")
        .claim("kore_suborg", "acme")
        .build()

    private val check = CallerCheck(
        JwtDecoder { value ->
            when (value) {
                WORKLOAD_TOKEN -> workload
                KEY_SET_DOWN_TOKEN -> throw JwtException("The key set could not be read.")
                else -> throw BadJwtException("The token is not known.")
            }
        },
        personClients = emptySet(),
    )

    private val service = GrantService(
        store = InMemoryGrantStore(),
        policies = InMemoryPolicyStore(),
        provider = RecordingIdentityProvider(),
        notices = RecordingNoticeSink(),
        clock = Clock.systemUTC(),
    )

    private val mockMvc: MockMvc =
        MockMvcBuilders.standaloneSetup(
            GrantRequestsController(service),
            DecisionsController(service),
            PoliciesController(InMemoryPolicyStore()),
        )
            .setControllerAdvice(ApiErrors())
            .addInterceptors(CallerCheckInterceptor(check))
            .build()

    private fun call(route: Pair<HttpMethod, String>, authorization: String?): ResultActions {
        val builder = request(route.first, route.second)
        authorization?.let { builder.header(HttpHeaders.AUTHORIZATION, it) }
        return mockMvc.perform(builder)
    }

    @Test
    fun `each of the nine routes answers 401 that names the header to a call with no token`() {
        NINE_ROUTES.forEach { route ->
            val response = call(route, null).andReturn().response
            assertEquals(401, response.status, "${route.first} ${route.second}")
            assertTrue(response.contentAsString.contains("Authorization"), response.contentAsString)
        }
    }

    @Test
    fun `each of the nine routes answers 401 to a token that the key set does not sign`() {
        NINE_ROUTES.forEach { route ->
            val response = call(route, "Bearer $FORGED_TOKEN").andReturn().response
            assertEquals(401, response.status, "${route.first} ${route.second}")
            assertTrue(response.contentAsString.contains("signature"), response.contentAsString)
        }
    }

    @Test
    fun `each of the nine routes answers 503 that names the key set when the key set cannot be read`() {
        NINE_ROUTES.forEach { route ->
            val response = call(route, "Bearer $KEY_SET_DOWN_TOKEN").andReturn().response
            assertEquals(503, response.status, "${route.first} ${route.second}")
            assertTrue(response.contentAsString.contains("key set"), response.contentAsString)
        }
    }

    @Test
    fun `a workload token gets past the check on each of the nine routes`() {
        NINE_ROUTES.forEach { route ->
            val status = call(route, "Bearer $WORKLOAD_TOKEN").andReturn().response.status
            assertFalse(status == 401 || status == 503, "${route.first} ${route.second} answered $status")
        }
    }

    @Test
    fun `the check covers the nine routes and no worker identity route`() {
        val matcher = AntPathMatcher()
        fun covered(path: String) = CALLER_CHECKED_ROUTES.any { matcher.match(it, path) }

        NINE_ROUTES.forEach { (_, path) ->
            assertTrue(covered(path), "The caller check must cover $path. Add its pattern to CALLER_CHECKED_ROUTES.")
        }
        listOf(WORKER_IDENTITIES, "$WORKER_IDENTITIES/wid-1").forEach { path ->
            assertFalse(covered(path), "The caller check must leave $path to the worker check. Remove its pattern from CALLER_CHECKED_ROUTES.")
        }
    }
}
