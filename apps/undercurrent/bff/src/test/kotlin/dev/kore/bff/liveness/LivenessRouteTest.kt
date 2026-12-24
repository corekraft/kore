package dev.kore.bff.liveness

import dev.kore.bff.flags.FlagStates
import dev.kore.bff.get
import dev.kore.bff.signin.FakeIssuer
import dev.kore.bff.startApp
import dev.kore.bff.startAppWith
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.net.URI
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

private const val LIVENESS_ON = """{"undercurrent.liveness-route":true}"""

private val SIGNIN_PROPERTIES =
    arrayOf(
        "GOLDEN_PATH_SIGNIN=true",
        "OIDC_ISSUER_URI=${FakeIssuer.uri}",
        "OIDC_CLIENT_ID=golden-path",
        "OIDC_CLIENT_SECRET=test-only-secret-value",
    )

class LivenessFlagOn {
    @Bean @Primary fun livenessOnStates(): FlagStates = FlagStates { LIVENESS_ON }
}

class LivenessRouteTest :
    DescribeSpec({
        lateinit var context: ConfigurableApplicationContext
        lateinit var flagOnContext: ConfigurableApplicationContext

        beforeSpec {
            context = startApp(*SIGNIN_PROPERTIES)
            flagOnContext = startAppWith(LivenessFlagOn::class.java, *SIGNIN_PROPERTIES)
        }
        afterSpec {
            context.close()
            flagOnContext.close()
        }

        describe("the liveness route with sign-in on") {
            it("sends a signed-out request to sign-in while the liveness flag is absent") {
                val response = context.get(LIVENESS_PATH)
                response.statusCode() shouldBe 302
                URI.create(response.headers().firstValue("Location").orElse("")).path shouldBe
                    "/oauth2/authorization/golden-path"
            }

            it("answers the word up with no session while the liveness flag is on") {
                val response = flagOnContext.get(LIVENESS_PATH)
                response.statusCode() shouldBe 200
                response.body() shouldBe "up"
            }

            it("keeps the whoami route behind sign-in while the liveness flag is on, so an anonymous request goes to sign-in") {
                val response = flagOnContext.get("/api/whoami")
                response.statusCode() shouldBe 302
                URI.create(response.headers().firstValue("Location").orElse("")).path shouldBe
                    "/oauth2/authorization/golden-path"
            }
        }
    })
