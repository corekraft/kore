package dev.kore.bff.liveness

import dev.kore.bff.get
import dev.kore.bff.signin.FakeIssuer
import dev.kore.bff.startApp
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.net.URI
import org.springframework.context.ConfigurableApplicationContext

class LivenessRouteTest :
    DescribeSpec({
        lateinit var context: ConfigurableApplicationContext

        beforeSpec {
            context =
                startApp(
                    "GOLDEN_PATH_SIGNIN=true",
                    "OIDC_ISSUER_URI=${FakeIssuer.uri}",
                    "OIDC_CLIENT_ID=golden-path",
                    "OIDC_CLIENT_SECRET=test-only-secret-value",
                )
        }
        afterSpec { context.close() }

        describe("the liveness route with sign-in on") {
            it("answers 200 with the word up and no other text, with no session") {
                val response = context.get(LIVENESS_PATH)
                response.statusCode() shouldBe 200
                response.body() shouldBe "up"
            }

            it("keeps the whoami route behind sign-in, so an anonymous request goes to sign-in") {
                val response = context.get("/api/whoami")
                response.statusCode() shouldBe 302
                URI.create(response.headers().firstValue("Location").orElse("")).path shouldBe
                    "/oauth2/authorization/golden-path"
            }
        }
    })
