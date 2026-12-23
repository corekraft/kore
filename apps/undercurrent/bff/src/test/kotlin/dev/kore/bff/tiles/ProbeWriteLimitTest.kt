package dev.kore.bff.tiles

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe

private const val LIMIT_ON = """{"undercurrent.tile-probe-rate-limit":true}"""
private const val LIMIT_OFF = """{"undercurrent.tile-probe-rate-limit":false}"""
private const val ONE_MINUTE = 60_000L

private fun limitWith(
    flags: String,
    clock: () -> Long,
): ProbeWriteLimit = ProbeWriteLimit(FlagStates { flags }, clock)

class ProbeWriteLimitTest :
    DescribeSpec({
        describe("the probe write limit") {
            it("admits every probe write while the limit flag is off") {
                val limit = limitWith(LIMIT_OFF) { 0L }

                (1..61).all { limit.admit() } shouldBe true
            }

            it("admits the first 60 probe writes of a minute and refuses the 61st") {
                val limit = limitWith(LIMIT_ON) { 0L }

                (1..60).all { limit.admit() } shouldBe true
                limit.admit() shouldBe false
            }

            it("admits probe writes again once a minute has passed since the first of them") {
                var now = 0L
                val limit = limitWith(LIMIT_ON) { now }
                (1..60).forEach { limit.admit() }
                limit.admit() shouldBe false

                now = ONE_MINUTE

                limit.admit() shouldBe true
            }
        }
    })
