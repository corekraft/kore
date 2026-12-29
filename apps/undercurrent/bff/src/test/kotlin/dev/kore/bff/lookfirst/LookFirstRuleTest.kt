package dev.kore.bff.lookfirst

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.math.BigDecimal

class LookFirstRuleTest :
    DescribeSpec({
        describe("the look-first rule") {
            it("lists nothing when no check fails") {
                LookFirstRule.of(QUIET) shouldBe emptyList()
            }

            it("ranks a prod outage above every other check") {
                LookFirstRule.of(
                        LookFirstFacts(
                            prodOutage = true,
                            redMain = true,
                            blockedOrSilentAgent = true,
                            nonprodOutage = true,
                            staleSource = true,
                        )
                    )
                    .first() shouldBe LookFirstCheck.PROD_OUTAGE
            }

            it("lists the failing checks in the fixed look-first order") {
                LookFirstRule.of(
                    LookFirstFacts(
                        staleSource = true,
                        nonprodOutage = true,
                        overdueProof = true,
                        blockedOrSilentAgent = true,
                        spendProjection = BigDecimal("120.00"),
                        spendLine = BigDecimal("100.00"),
                        redMain = true,
                        prodOutage = true,
                    )
                ) shouldBe
                    listOf(
                        LookFirstCheck.PROD_OUTAGE,
                        LookFirstCheck.RED_MAIN,
                        LookFirstCheck.SPEND_PAST_LINE,
                        LookFirstCheck.BLOCKED_OR_SILENT_AGENT,
                        LookFirstCheck.OVERDUE_PROOF,
                        LookFirstCheck.NONPROD_OUTAGE,
                        LookFirstCheck.STALE_SOURCE,
                    )
            }

            it("skips the spend check when no spend line is set") {
                LookFirstRule.of(
                    QUIET.copy(spendProjection = BigDecimal("120.00"), spendLine = null)
                ) shouldBe emptyList()
            }

            it("changes nothing for a very high spend projection while no line is set") {
                val withoutSpend = LookFirstRule.of(QUIET.copy(redMain = true))
                val withHugeSpend =
                    LookFirstRule.of(
                        QUIET.copy(redMain = true, spendProjection = BigDecimal("1000000000.00"))
                    )

                withHugeSpend shouldBe withoutSpend
            }

            it("does not count a spend projection equal to the line as past it") {
                val line = BigDecimal("100.00")
                val atLine = QUIET.copy(spendProjection = line, spendLine = line)

                LookFirstRule.of(atLine) shouldBe emptyList()
            }
        }

        describe("the fixtures of the look-first rule") {
            it("has exactly one fixture for each of the seven checks") {
                LOOK_FIRST_FIXTURES.map { it.check }.sortedBy { it.ordinal } shouldBe
                    LookFirstCheck.entries.toList()
            }

            LOOK_FIRST_FIXTURES.forEach { fixture ->
                it("places ${fixture.check.wire} as the only failing check in its fixture") {
                    LookFirstRule.of(fixture.facts) shouldBe listOf(fixture.check)
                }
            }
        }
    })
