package dev.kore.bff.session

import dev.kore.bff.SessionEndOn
import dev.kore.bff.TestClock
import dev.kore.bff.signin.FakeIssuer
import dev.kore.bff.startApp
import dev.kore.bff.startAppWith
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import jakarta.servlet.Filter
import java.time.Duration
import java.time.Instant
import java.util.UUID
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken
import org.springframework.security.oauth2.core.oidc.OidcIdToken
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.RequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import tools.jackson.databind.json.JsonMapper

private val SIGNED_IN_AT: Instant = Instant.parse("2026-01-05T08:00:00Z")

private val signinProperties: Array<String> =
    arrayOf(
        "GOLDEN_PATH_SIGNIN=true",
        "OIDC_ISSUER_URI=${FakeIssuer.uri}",
        "OIDC_CLIENT_ID=golden-path",
        "OIDC_CLIENT_SECRET=${UUID.randomUUID()}",
    )

private fun signedInSession(): MockHttpSession {
    val token =
        OidcIdToken(
            UUID.randomUUID().toString(),
            SIGNED_IN_AT,
            SIGNED_IN_AT.plusSeconds(300),
            mapOf("sub" to "probe-subject", "auth_time" to SIGNED_IN_AT),
        )
    val authorities = listOf(SimpleGrantedAuthority("ROLE_USER"))
    val authentication =
        OAuth2AuthenticationToken(DefaultOidcUser(authorities, token), authorities, "golden-path")
    return MockHttpSession().apply {
        setAttribute(
            HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
            SecurityContextImpl(authentication),
        )
    }
}

private fun ConfigurableApplicationContext.answer(
    request: RequestBuilder
): MockHttpServletResponse {
    val mockMvc: MockMvc =
        MockMvcBuilders.webAppContextSetup(this as WebApplicationContext)
            .addFilters<DefaultMockMvcBuilder>(
                getBean("springSecurityFilterChain", Filter::class.java)
            )
            .build()
    return mockMvc.perform(request).andReturn().response
}

class SessionEndRouteTest :
    DescribeSpec({
        lateinit var on: ConfigurableApplicationContext
        lateinit var off: ConfigurableApplicationContext

        beforeSpec {
            on = startAppWith(SessionEndOn::class.java, *signinProperties)
            off = startApp(*signinProperties)
        }
        afterEach { TestClock.reset() }
        afterSpec {
            on.close()
            off.close()
        }

        describe("the whoami route with the session end flag on") {
            it("says how long the session has left and gives the token that a write needs") {
                TestClock.set(SIGNED_IN_AT.plus(Duration.ofHours(7)))

                val response = on.answer(get("/api/whoami").session(signedInSession()))

                val body = JsonMapper.builder().build().readTree(response.contentAsString)
                body.get("signedIn").asBoolean() shouldBe true
                body.get("secondsLeft").asLong() shouldBe 3600L
                body.get("csrf").get("header").asString() shouldBe "X-CSRF-TOKEN"
                body.get("csrf").get("token").asString().isBlank() shouldBe false
            }

            it("sends a session to sign-in eight hours after the sign-in") {
                TestClock.set(SIGNED_IN_AT.plus(Duration.ofHours(8)))

                val response = on.answer(get("/api/whoami").session(signedInSession()))

                response.status shouldBe 302
                response.redirectedUrl shouldContain "/oauth2/authorization/golden-path"
            }
        }

        describe("sign-in with the session end flag off") {
            it("answers whoami with the fixed body, however long ago the sign-in was") {
                val response = off.answer(get("/api/whoami").session(signedInSession()))

                response.status shouldBe 200
                response.contentAsString shouldBe """{"signedIn":true}"""
            }

            it("asks the identity provider for no maximum age") {
                val response = off.answer(get("/oauth2/authorization/golden-path"))

                response.redirectedUrl shouldNotContain "max_age"
            }
        }
    })
