package dev.kore.bff.signin

import dev.kore.bff.registration.REGISTRATION_PATH
import dev.kore.bff.startApp
import dev.kore.bff.wayfinder.WAYFINDER_PATH
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import jakarta.servlet.Filter
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext

private const val SIBLING_PATH = "/api/registration/keys"

class BearerChainPathsTest :
    DescribeSpec({
        lateinit var context: ConfigurableApplicationContext

        beforeSpec {
            context =
                startApp(
                    "GOLDEN_PATH_SIGNIN=true",
                    "OIDC_ISSUER_URI=${FakeIssuer.uri}",
                    "OIDC_CLIENT_ID=golden-path",
                    "OIDC_CLIENT_SECRET=${listOf("probe", "client", "secret").joinToString("-")}",
                )
        }
        afterSpec { context.close() }

        val mockMvc: MockMvc by lazy {
            MockMvcBuilders.webAppContextSetup(context as WebApplicationContext)
                .addFilters<DefaultMockMvcBuilder>(
                    context.getBean("springSecurityFilterChain", Filter::class.java)
                )
                .build()
        }

        describe("the bearer chain, with sign-in enabled") {
            it(
                "lets a POST with no session reach the registration path, with no sign-in or CSRF refusal"
            ) {
                val response = mockMvc.perform(post(REGISTRATION_PATH)).andReturn().response
                response.status shouldNotBe 302
                response.status shouldNotBe 403
            }

            it(
                "lets a PUT with no session reach the Wayfinder path, with no sign-in or CSRF refusal"
            ) {
                val response = mockMvc.perform(put(WAYFINDER_PATH)).andReturn().response
                response.status shouldNotBe 302
                response.status shouldNotBe 403
            }

            it("still sends a GET with no session on a sibling path to sign-in") {
                val response = mockMvc.perform(get(SIBLING_PATH)).andReturn().response
                response.status shouldBe 302
            }

            it("keeps the registration path out of the sign-in public routes") {
                RoutePolicy.publicPatterns shouldNotContain REGISTRATION_PATH
            }
        }
    })
