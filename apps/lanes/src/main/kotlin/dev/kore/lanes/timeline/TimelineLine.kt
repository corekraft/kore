package dev.kore.lanes.timeline

import dev.kore.lanes.redaction.refusal
import java.time.Instant

enum class TimelineResult {
    FIRED,
    REFUSED,
    DRY_RUN,
}

data class TimelineLine(
    val lineId: String,
    val at: Instant,
    val rule: String,
    val event: String,
    val before: String?,
    val after: String?,
    val result: TimelineResult,
    val text: String,
) {
    init {
        require(LINE_ID_PATTERN.matches(lineId)) { "lineId must match ${LINE_ID_PATTERN.pattern}" }
        require(refusal(lineId) == null) { "lineId must not contain a secret value; build it from the rule and event names" }
    }

    fun toView(): TimelineLineView =
        TimelineLineView(
            at = at.toString(),
            rule = rule,
            event = event,
            before = before,
            after = after,
            result =
                when (result) {
                    TimelineResult.FIRED -> "fired"
                    TimelineResult.REFUSED -> "refused"
                    TimelineResult.DRY_RUN -> "dry-run"
                },
        )

    companion object {
        val LINE_ID_PATTERN = Regex("^[A-Za-z0-9._:-]{1,128}$")
    }
}

data class TimelineLineView(
    val at: String,
    val rule: String,
    val event: String,
    val before: String?,
    val after: String?,
    val result: String,
)
