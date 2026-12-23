package dev.kore.bff.liveness

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import org.springframework.http.HttpStatus

private const val FLAG_ON = """{"undercurrent.liveness-route":true}"""
private const val FLAG_OFF = """{"undercurrent.liveness-route":false}"""

class LivenessControllerTest :
    DescribeSpec({
        describe("the liveness route") {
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
