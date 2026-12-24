package dev.kore.bff.health

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.MockMvcBuilders

private const val HEALTH_ON = """{"undercurrent.bff-health-route":true}"""
private const val HEALTH_OFF = """{"undercurrent.bff-health-route":false}"""

private fun routesWith(flags: String): MockMvc =
    MockMvcBuilders.standaloneSetup(BffHealthRoute(FlagStates { flags })).build()

class BffHealthRouteTest :
    DescribeSpec({
        describe("the BFF health route") {
            it("answers 200 with the body status UP and no other detail, while the flag is on") {
                val response =
                    routesWith(HEALTH_ON).perform(get("/api/health")).andReturn().response

                response.status shouldBe 200
                response.contentAsString shouldBe """{"status":"UP"}"""
            }

            it("answers 404 while the flag is off") {
                val response =
                    routesWith(HEALTH_OFF).perform(get("/api/health")).andReturn().response

                response.status shouldBe 404
            }
        }
    })
