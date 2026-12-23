package dev.kore.bff.liveness

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe

class LivenessControllerTest :
    DescribeSpec({
        describe("the liveness route") {
            it("answers the word up and nothing else") {
                LivenessController().up() shouldBe "up"
            }
        }
    })
