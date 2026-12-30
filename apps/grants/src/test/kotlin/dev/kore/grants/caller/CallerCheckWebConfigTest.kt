package dev.kore.grants.caller

import dev.kore.grants.api.ApiErrors
import dev.kore.grants.api.DecisionsController
import dev.kore.grants.api.GrantRequestsController
import dev.kore.grants.api.PoliciesController
import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.decisions.PolicyStore
import dev.kore.grants.provider.RecordingIdentityProvider
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.InMemoryGrantStore
import dev.kore.grants.service.RecordingNoticeSink
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.WebApplicationContextRunner
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpMethod
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.util.AntPathMatcher
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.config.annotation.EnableWebMvc
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping
import java.time.Clock

private const val ISSUER = "https://keycloak.example/realms/platform"
private const val KEY_SET = "https://keycloak.example/realms/platform/protocol/openid-connect/certs"
private val CHECKED_ROUTES: List<Pair<HttpMethod, String>> = listOf(
    HttpMethod.POST to "/api/v1/grant-requests",
    HttpMethod.GET to "/api/v1/grant-requests",
    HttpMethod.GET to "/api/v1/grant-requests/gr-1",
    HttpMethod.DELETE to "/api/v1/grant-requests/gr-1",
    HttpMethod.POST to "/api/v1/grant-requests/gr-1/decision",
    HttpMethod.GET to "/api/v1/grants",
    HttpMethod.POST to "/api/v1/grants/gr-1/revoke",
    HttpMethod.GET to "/api/v1/approval-policies/provider-a/service-b",
    HttpMethod.PUT to "/api/v1/approval-policies/provider-a/service-b",
)
private val WORKER_IDENTITY_ROUTE: Pair<HttpMethod, String> = HttpMethod.POST to "/api/v1/worker-identities"
private val WORKER_IDENTITY_CHECKED_ROUTES: List<String> = listOf(
    "/api/v1/worker-identities",
    "/api/v1/worker-identities/**",
)

class CallerCheckWebConfigTest {
    private val checkOn =
        WebApplicationContextRunner()
            .withUserConfiguration(CallerCheckConfig::class.java, CallerCheckWebConfig::class.java, RoutesFixture::class.java)
            .withPropertyValues(
                "grants.caller-check.enabled=true",
                "grants.caller-tokens.issuer=$ISSUER",
                "grants.caller-tokens.jwk-set-uri=$KEY_SET",
            )

    private val checkOff =
        WebApplicationContextRunner()
            .withUserConfiguration(CallerCheckConfig::class.java, CallerCheckWebConfig::class.java, RoutesFixture::class.java)

    @Test
    fun `with the check on, each of the nine routes answers 401 to a call with no token`() {
        checkOn.run { context ->
            assertNull(context.startupFailure, "grants did not start with the check on")
            val mockMvc = MockMvcBuilders.webAppContextSetup(context).build()

            CHECKED_ROUTES.forEach { (method, path) ->
                val status = statusOf(mockMvc, method, path)
                assertEquals(401, status, "$method $path")
            }
        }
    }

    @Test
    fun `with the check on, a worker identity route gets no caller check`() {
        checkOn.run { context ->
            assertNull(context.startupFailure, "grants did not start with the check on")
            val mockMvc = MockMvcBuilders.webAppContextSetup(context).build()

            val status = statusOf(mockMvc, WORKER_IDENTITY_ROUTE.first, WORKER_IDENTITY_ROUTE.second)

            assertEquals(200, status, "${WORKER_IDENTITY_ROUTE.first} ${WORKER_IDENTITY_ROUTE.second}")
        }
    }

    @Test
    fun `with the check off, no route answers 401 from the caller check`() {
        checkOff.run { context ->
            assertNull(context.startupFailure, "grants did not start with the check off")
            val mockMvc = MockMvcBuilders.webAppContextSetup(context).build()

            (CHECKED_ROUTES + WORKER_IDENTITY_ROUTE).forEach { (method, path) ->
                val status = statusOf(mockMvc, method, path)
                assertFalse(status == 401, "$method $path answered $status")
            }
        }
    }

    @Test
    fun `every route of the web context is checked by the caller check or by the worker identity check`() {
        checkOn.run { context ->
            assertNull(context.startupFailure, "grants did not start with the check on")
            val patterns =
                context.getBean(RequestMappingHandlerMapping::class.java).handlerMethods.keys
                    .flatMap { it.patternValues }
                    .distinct()

            val uncovered = patterns.filterNot { coveredByAChecker(it) }.sorted()

            assertTrue(
                uncovered.isEmpty(),
                "No check covers ${uncovered.joinToString()}. Add each pattern to CALLER_CHECKED_ROUTES in CallerCheckWebConfig.kt, " +
                    "or to the worker identity routes.",
            )
        }
    }

    private fun coveredByAChecker(pattern: String): Boolean {
        val sample = pattern.replace(Regex("\\{[^}]+}"), "sample")
        val matcher = AntPathMatcher()
        return (CALLER_CHECKED_ROUTES + WORKER_IDENTITY_CHECKED_ROUTES).any { matcher.match(it, sample) }
    }

    private fun statusOf(mockMvc: MockMvc, method: HttpMethod, path: String): Int =
        mockMvc.perform(request(method, path)).andReturn().response.status

    @Configuration(proxyBeanMethods = false)
    @EnableWebMvc
    class RoutesFixture {
        @Bean
        fun grantService(): GrantService =
            GrantService(
                store = InMemoryGrantStore(),
                policies = InMemoryPolicyStore(),
                provider = RecordingIdentityProvider(),
                notices = RecordingNoticeSink(),
                clock = Clock.systemUTC(),
            )

        @Bean
        fun policyStore(): PolicyStore = InMemoryPolicyStore()

        @Bean
        fun apiErrors(): ApiErrors = ApiErrors()

        @Bean
        fun grantRequestsController(service: GrantService): GrantRequestsController = GrantRequestsController(service)

        @Bean
        fun decisionsController(service: GrantService): DecisionsController = DecisionsController(service)

        @Bean
        fun policiesController(store: PolicyStore): PoliciesController = PoliciesController(store)

        @Bean
        fun workerIdentityStub(): WorkerIdentityStub = WorkerIdentityStub()
    }

    @RestController
    class WorkerIdentityStub {
        @PostMapping("/api/v1/worker-identities")
        fun create(): String = "created"
    }
}
