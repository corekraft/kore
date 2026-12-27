package dev.kore.flagger.metrics

import dev.kore.flagger.holds.HoldAllRow
import dev.kore.flagger.rollout.ReturnNotice
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime

class MetricsTest {
    private val now = OffsetDateTime.parse("2026-12-19T12:00:00Z")

    @Test
    fun `the notice age is 3660 seconds for a notice opened 61 minutes before now`() {
        val notice = notice(openedAt = now.minusMinutes(61))

        assertEquals(3660L, oldestReturnNoticeAgeSeconds(listOf(notice), now))
    }

    @Test
    fun `with two open notices the older one sets the age`() {
        val older = notice(openedAt = now.minusMinutes(61))
        val newer = notice(openedAt = now.minusMinutes(5))

        assertEquals(3660L, oldestReturnNoticeAgeSeconds(listOf(newer, older), now))
    }

    @Test
    fun `an empty list of notices gives an age of 0`() {
        assertEquals(0L, oldestReturnNoticeAgeSeconds(emptyList(), now))
    }

    @Test
    fun `the hold age is 691200 seconds for a standing hold that began 8 days before now`() {
        val hold = hold(standing = true, since = now.minusDays(8))

        assertEquals(691200L, oldestHoldAgeSeconds(listOf(hold), now))
    }

    @Test
    fun `a hold row with standing false counts for none and the age is 0`() {
        val lifted = hold(standing = false, since = now.minusDays(8))

        assertEquals(0L, oldestHoldAgeSeconds(listOf(lifted), now))
    }

    @Test
    fun `a row that does not stand is ignored when a standing hold sets the age`() {
        val lifted = hold(standing = false, since = now.minusDays(8))
        val standing = hold(standing = true, since = now.minusHours(1))

        assertEquals(3600L, oldestHoldAgeSeconds(listOf(lifted, standing), now))
    }

    @Test
    fun `the metric names are the two names that the gauge ticket registers`() {
        assertEquals("flag_service_oldest_return_notice_age_seconds", RETURN_NOTICE_AGE_METRIC)
        assertEquals("flag_service_oldest_hold_age_seconds", HOLD_AGE_METRIC)
    }

    private fun notice(openedAt: OffsetDateTime): ReturnNotice =
        ReturnNotice(recordId = 1L, flag = "screen", stage = 1, openedAt = openedAt)

    private fun hold(standing: Boolean, since: OffsetDateTime): HoldAllRow =
        HoldAllRow(standing = standing, since = since, reason = "the hold stands", checkedAt = now)
}
