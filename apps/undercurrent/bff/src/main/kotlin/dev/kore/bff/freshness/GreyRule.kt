package dev.kore.bff.freshness

import dev.kore.bff.records.SubjectKind
import java.time.Duration
import java.time.Instant

private const val LANE_PROMISE_MINUTES = 90L

enum class ReportedState {
    HEALTHY,
    BAD,
}

enum class SubjectColour {
    GREEN,
    RED,
    GREY,
}

data class Report(
    val at: Instant,
    val state: ReportedState,
)

object PromisedReports {
    fun of(kind: SubjectKind): Duration =
        when (kind) {
            SubjectKind.LANE -> {
                Duration.ofMinutes(LANE_PROMISE_MINUTES)
            }

            else -> {
                throw IllegalArgumentException(
                    "No promised report time for kind `${kind.wire}`. " +
                        "Add the kind to PromisedReports.of in GreyRule.kt."
                )
            }
        }
}

object GreyRule {
    fun colourOf(
        kind: SubjectKind,
        reports: List<Report>,
        now: Instant,
    ): SubjectColour {
        val promised = PromisedReports.of(kind)
        val (fresh, late) = reports.partition { isFresh(it, now, promised) }
        return when {
            fresh.any { it.state == ReportedState.BAD } -> SubjectColour.RED
            late.isNotEmpty() || fresh.isEmpty() -> SubjectColour.GREY
            else -> SubjectColour.GREEN
        }
    }

    private fun isFresh(
        report: Report,
        now: Instant,
        promised: Duration,
    ): Boolean = !report.at.isAfter(now) && Duration.between(report.at, now) <= promised
}
