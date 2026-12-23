package dev.kore.bff.spend

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.math.BigDecimal
import java.time.Duration

private fun exact(value: String): BigDecimal = BigDecimal(value).stripTrailingZeros()

private fun measured(projection: SpendProjection): SpendProjection.Measured =
    projection as? SpendProjection.Measured
        ?: error("Expected a measured projection, got $projection")

private fun projectOf(usage: List<UsageRecord>): SpendProjection =
    SpendRule.project(usage, PinnedPrices.table, SPEND_NOW)

private val HALF_HOUR_AGO = SPEND_NOW.minus(Duration.ofMinutes(30))

class SpendRuleTest :
    DescribeSpec({
        describe("the spend projection") {
            PROJECTION_FIXTURES.forEach { fixture ->
                it("gives the expected projection for ${fixture.name}") {
                    val projection = measured(projectOf(fixture.usage))

                    projection.spentToday.stripTrailingZeros() shouldBe exact(fixture.spentToday)
                    projection.projectedToday.stripTrailingZeros() shouldBe
                        exact(fixture.projectedToday)
                }
            }

            it("multiplies each kind of token by its own rate for the model") {
                val everyKind =
                    UsageRecord(
                        at = HALF_HOUR_AGO,
                        model = HAIKU,
                        tokens =
                            TokenCounts(
                                input = MILLION,
                                cacheWrite5m = MILLION,
                                cacheWrite1h = MILLION,
                                cacheRead = MILLION,
                                output = MILLION,
                            ),
                    )

                val projection = measured(projectOf(listOf(everyKind)))

                projection.spentToday.stripTrailingZeros() shouldBe exact("0.935")
            }

            it("charges a request whose prompt is over the step at the over-step rate") {
                val overStep =
                    UsageRecord(
                        at = HALF_HOUR_AGO,
                        model = HAIKU,
                        tokens = TokenCounts(input = MILLION),
                        promptTokens = PROMPT_STEP_TOKENS + 1,
                    )

                measured(projectOf(listOf(overStep))).spentToday.stripTrailingZeros() shouldBe
                    exact("0.5")
            }

            it("charges a request whose prompt is exactly at the step at the low rate") {
                val atStep =
                    UsageRecord(
                        at = HALF_HOUR_AGO,
                        model = HAIKU,
                        tokens = TokenCounts(input = MILLION),
                        promptTokens = PROMPT_STEP_TOKENS,
                    )

                measured(projectOf(listOf(atStep))).spentToday.stripTrailingZeros() shouldBe
                    exact("0.1")
            }

            it("shows not measured for a model with no price, never zero") {
                val unpriced =
                    UsageRecord(HALF_HOUR_AGO, UNPRICED, TokenCounts(input = MILLION))

                projectOf(listOf(unpriced)) shouldBe SpendProjection.NotMeasured(setOf(UNPRICED))
            }

            it("states that the day ends at midnight UTC") {
                measured(projectOf(emptyList())).note shouldBe "The day ends at midnight UTC."
            }

            it("leaves out usage from before the start of the day") {
                val yesterday = haikuInput("2026-12-22T23:30:00Z", MILLION)

                measured(projectOf(listOf(yesterday))).spentToday.stripTrailingZeros() shouldBe
                    exact("0")
            }
        }

        describe("the pinned price table") {
            it("prices the haiku model at its pinned input rate per million tokens") {
                PinnedPrices.table.getValue(HAIKU).inputPerMTok.stripTrailingZeros() shouldBe
                    exact("0.1")
            }

            it("prices the haiku model above the prompt step at its pinned over-step input rate") {
                val overStep = PinnedPrices.table.getValue(HAIKU).overStep
                overStep?.inputPerMTok?.stripTrailingZeros() shouldBe exact("0.5")
            }

            it("names the date its prices were pinned") {
                PinnedPrices.AS_OF shouldBe "2026-12-21"
            }

            it("names the file its prices were copied from") {
                PinnedPrices.SOURCE shouldBe "tools/harness/src/flow/writer-prices.ts"
            }
        }
    })
