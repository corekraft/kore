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

private fun verdictOf(
    vararg reports: Report,
    at: Instant = now,
): Verdict = GreyRule.verdict(SubjectKind.LANE, reports.toList(), at)

class GreyRuleTest :
    DescribeSpec({
        describe("GreyRule.verdict for a lane, whose promised report time is 90 minutes") {
            it("shows green when its only report is fresh and healthy") {
                verdictOf(healthyAgo(10)) shouldBe Verdict.GREEN
            }

            it("counts a report exactly 90 minutes old as on time") {
                verdictOf(healthyAgo(90)) shouldBe Verdict.GREEN
            }

            it("shows grey, never green, when its only report is one minute late") {
                verdictOf(healthyAgo(91)) shouldBe Verdict.GREY
            }

            it(
                "shows grey when the same report is read two hours later, because the clock is passed in"
            ) {
                verdictOf(healthyAgo(10), at = now.plus(Duration.ofHours(2))) shouldBe Verdict.GREY
            }

            it(
                "shows grey for a late healthy report even when a fresh healthy report sits beside it"
            ) {
                verdictOf(healthyAgo(10), healthyAgo(120)) shouldBe Verdict.GREY
            }

            it("shows grey, never green, for a healthy report dated after the clock") {
                val futureReport = Report(now.plus(Duration.ofMinutes(5)), ReportedState.HEALTHY)

                verdictOf(futureReport) shouldBe Verdict.GREY
            }

            it("shows grey for a late bad report, because a late report says nothing fresh") {
                verdictOf(badAgo(120)) shouldBe Verdict.GREY
            }

            it("shows grey for a subject that never reported") {
                verdictOf() shouldBe Verdict.GREY
            }

            it("shows red for a fresh bad report") {
                verdictOf(badAgo(5)) shouldBe Verdict.RED
            }

            it(
                "shows red for a fresh bad report beside a late report, so the bad state wins over the missing one"
            ) {
                verdictOf(badAgo(5), healthyAgo(300)) shouldBe Verdict.RED
            }

            it("shows red for a fresh bad report beside a fresh healthy report") {
                verdictOf(healthyAgo(5), badAgo(6)) shouldBe Verdict.RED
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
