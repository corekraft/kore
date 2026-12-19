package dev.kore.flagger.metrics

import dev.kore.flagger.holds.HoldAllRow
import dev.kore.flagger.rollout.ReturnNotice
import java.time.Duration
import java.time.OffsetDateTime

const val RETURN_NOTICE_AGE_METRIC = "flag_service_oldest_return_notice_age_seconds"

const val HOLD_AGE_METRIC = "flag_service_oldest_hold_age_seconds"

fun oldestReturnNoticeAgeSeconds(notices: List<ReturnNotice>, now: OffsetDateTime): Long {
    val oldest = notices.minOfOrNull { it.openedAt } ?: return 0L
    return secondsBetween(oldest, now)
}

fun oldestHoldAgeSeconds(holds: List<HoldAllRow>, now: OffsetDateTime): Long {
    val oldest = holds.filter { it.standing }.minOfOrNull { it.since } ?: return 0L
    return secondsBetween(oldest, now)
}

private fun secondsBetween(since: OffsetDateTime, now: OffsetDateTime): Long = Duration.between(since, now).seconds
