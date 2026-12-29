package dev.kore.bff.liveness

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.MockMvcBuilders

private const val FLAG_ON = """{"undercurrent.liveness-route":true}"""
private const val FLAG_OFF = """{"undercurrent.liveness-route":false}"""

private fun mockMvcFor(flagState: String?): MockMvc =
    MockMvcBuilders.standaloneSetup(LivenessController(FlagStates { flagState })).build()

class LivenessControllerTest :
    DescribeSpec({
        describe("the liveness route") {
            it("serves the word up at GET /api/liveness over HTTP while the flag is on") {
                val response = mockMvcFor(FLAG_ON).perform(get(LIVENESS_PATH)).andReturn().response

                response.status shouldBe 200
                response.contentAsString shouldBe "up"
            }

            it("serves 404 at GET /api/liveness over HTTP while the flag is off") {
                val response = mockMvcFor(FLAG_OFF).perform(get(LIVENESS_PATH)).andReturn().response

                response.status shouldBe 404
            }

            it("answers 200 with the word up and nothing else while the flag is on") {
                val answer = LivenessController(FlagStates { FLAG_ON }).up()

                answer.statusCode shouldBe HttpStatus.OK
                answer.body shouldBe "up"
            }

            it("answers 404 with no body while the flag is absent from the state file") {
                val answer = LivenessController(FlagStates { null }).up()

                answer.statusCode shouldBe HttpStatus.NOT_FOUND
                answer.body shouldBe null
            }

            it("answers 404 while the state file names the flag false") {
                val answer = LivenessController(FlagStates { FLAG_OFF }).up()

                answer.statusCode shouldBe HttpStatus.NOT_FOUND
            }
        }
    })
