package dev.kore.bff.tiles

import dev.kore.bff.cockpit.RateDecision
import dev.kore.bff.cockpit.RateLimit
import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify

private const val LIMIT_ON = """{"undercurrent.tile-probe-rate-limit":true}"""
private const val LIMIT_OFF = """{"undercurrent.tile-probe-rate-limit":false}"""

class ProbeWriteLimitTest :
    DescribeSpec({
        describe("the probe write limit") {
            it("admits every probe write without asking the rate limit while the flag is off") {
                val rateLimit = mockk<RateLimit>()
                val limit = ProbeWriteLimit(FlagStates { LIMIT_OFF }, rateLimit)

                (1..61).all { limit.admit() } shouldBe true

                verify(exactly = 0) { rateLimit.admit(any()) }
            }

            it("admits a probe write the rate limit admits while the flag is on") {
                val rateLimit = mockk<RateLimit>()
                every { rateLimit.admit(any()) } returns RateDecision.Admitted

                ProbeWriteLimit(FlagStates { LIMIT_ON }, rateLimit).admit() shouldBe true
            }

            it("refuses a probe write the rate limit refuses while the flag is on") {
                val rateLimit = mockk<RateLimit>()
                every { rateLimit.admit(any()) } returns RateDecision.Refused

                ProbeWriteLimit(FlagStates { LIMIT_ON }, rateLimit).admit() shouldBe false
            }
        }
    })
