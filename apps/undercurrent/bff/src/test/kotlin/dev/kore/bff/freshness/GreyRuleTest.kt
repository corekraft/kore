package dev.kore.bff.freshness

import dev.kore.bff.records.SubjectKind
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import java.time.Duration
import java.time.Instant

private val now: Instant = Instant.parse("2026-12-23T10:00:00Z")

private fun healthyAgo(minutes: Long): Report =
    Report(now.minus(Duration.ofMinutes(minutes)), ReportedState.HEALTHY)

private fun badAgo(minutes: Long): Report =
    Report(now.minus(Duration.ofMinutes(minutes)), ReportedState.BAD)

private fun colourOf(
    vararg reports: Report,
    at: Instant = now,
): SubjectColour = GreyRule.colourOf(SubjectKind.LANE, reports.toList(), at)

class GreyRuleTest :
    DescribeSpec({
        describe("GreyRule.colourOf for a lane, whose promised report time is 90 minutes") {
            it("shows green when its only report is fresh and healthy") {
                colourOf(healthyAgo(10)) shouldBe SubjectColour.GREEN
            }

            it("counts a report exactly 90 minutes old as on time") {
                colourOf(healthyAgo(90)) shouldBe SubjectColour.GREEN
            }

            it("shows grey, never green, when its only report is one minute late") {
                colourOf(healthyAgo(91)) shouldBe SubjectColour.GREY
            }

            it(
                "shows grey when the same report is read two hours later, because the clock is passed in"
            ) {
                colourOf(healthyAgo(10), at = now.plus(Duration.ofHours(2))) shouldBe
                    SubjectColour.GREY
            }

            it(
                "shows grey for a late healthy report even when a fresh healthy report sits beside it"
            ) {
                colourOf(healthyAgo(10), healthyAgo(120)) shouldBe SubjectColour.GREY
            }

            it("shows grey, never green, for a healthy report dated after the clock") {
                val futureReport = Report(now.plus(Duration.ofMinutes(5)), ReportedState.HEALTHY)

                colourOf(futureReport) shouldBe SubjectColour.GREY
            }

            it("shows grey for a late bad report, because a late report says nothing fresh") {
                colourOf(badAgo(120)) shouldBe SubjectColour.GREY
            }

            it("shows grey for a subject that never reported") {
                colourOf() shouldBe SubjectColour.GREY
            }

            it("shows red for a fresh bad report") {
                colourOf(badAgo(5)) shouldBe SubjectColour.RED
            }

            it(
                "shows red for a fresh bad report beside a late report, so the bad state wins over the missing one"
            ) {
                colourOf(badAgo(5), healthyAgo(300)) shouldBe SubjectColour.RED
            }

            it("shows red for a fresh bad report beside a fresh healthy report") {
                colourOf(healthyAgo(5), badAgo(6)) shouldBe SubjectColour.RED
            }
        }

        describe("PromisedReports.of") {
            it("gives a lane a promised report time of 90 minutes") {
                PromisedReports.of(SubjectKind.LANE) shouldBe Duration.ofMinutes(90)
            }

            it(
                "names the kind and the place to add its time when the kind has no promised report time"
            ) {
                val error =
                    shouldThrow<IllegalArgumentException> { PromisedReports.of(SubjectKind.IDEA) }

                error.message.orEmpty() shouldContain "`idea`"
                error.message.orEmpty() shouldContain "PromisedReports.of"
            }
        }
    })
