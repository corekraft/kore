package dev.kore.flagger.metrics

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.holds.HoldAllRow
import dev.kore.flagger.rollout.ReturnNotice
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset

private val NOW: Instant = Instant.parse("2026-12-19T12:00:00Z")

class AgeGaugesTest {
    private val source: AgeSource = mock(AgeSource::class.java)
    private val clock = Clock.fixed(NOW, ZoneOffset.UTC)
    private val registry = SimpleMeterRegistry()

    private fun bind(clock: Clock = this.clock) {
        AgeGauges(source, clock).bindTo(registry)
    }

    private fun gaugeValue(name: String): Double = registry.get(name).gauge().value()

    private fun noticeOpenedAt(at: Instant): ReturnNotice =
        ReturnNotice(recordId = 1L, flag = "screen", stage = 2, openedAt = OffsetDateTime.ofInstant(at, ZoneOffset.UTC))

    private fun standingHoldSince(at: Instant): HoldAllRow =
        HoldAllRow(standing = true, since = OffsetDateTime.ofInstant(at, ZoneOffset.UTC), reason = "https://example.test/hold", checkedAt = OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC))

    @Test
    fun `reads the age of the oldest open return notice from the clock`() {
        given(source.openNotices()).willReturn(listOf(noticeOpenedAt(NOW.minus(Duration.ofMinutes(90)))))
        given(source.standingHolds()).willReturn(emptyList())

        bind()

        assertEquals(5400.0, gaugeValue(RETURN_NOTICE_AGE_METRIC))
    }

    @Test
    fun `reads the age of the standing hold from the clock`() {
        given(source.openNotices()).willReturn(emptyList())
        given(source.standingHolds()).willReturn(listOf(standingHoldSince(NOW.minus(Duration.ofDays(2)))))

        bind()

        assertEquals(172800.0, gaugeValue(HOLD_AGE_METRIC))
    }

    @Test
    fun `reads 0 for both gauges when no notice and no hold stands`() {
        given(source.openNotices()).willReturn(emptyList())
        given(source.standingHolds()).willReturn(emptyList())

        bind()

        assertEquals(0.0, gaugeValue(RETURN_NOTICE_AGE_METRIC))
        assertEquals(0.0, gaugeValue(HOLD_AGE_METRIC))
    }

    @Test
    fun `keeps the last notice age and does not throw when the notice read fails`() {
        val movingClock = MovingClock(NOW)
        given(source.openNotices()).willReturn(listOf(noticeOpenedAt(NOW.minusSeconds(60))))
        given(source.standingHolds()).willReturn(emptyList())
        bind(movingClock)
        assertEquals(60.0, gaugeValue(RETURN_NOTICE_AGE_METRIC))

        movingClock.advance(Duration.ofHours(1))
        given(source.openNotices()).willThrow(IllegalStateException("the connection was refused"))

        assertDoesNotThrow { assertEquals(60.0, gaugeValue(RETURN_NOTICE_AGE_METRIC)) }
    }

    @Test
    fun `reads NaN for the notice gauge when its first read fails and no value is kept`() {
        given(source.openNotices()).willThrow(IllegalStateException("the connection was refused"))
        given(source.standingHolds()).willReturn(emptyList())

        assertDoesNotThrow { bind() }

        assertTrue(gaugeValue(RETURN_NOTICE_AGE_METRIC).isNaN())
    }

    @Test
    fun `keeps the last hold age and does not throw when the hold read fails`() {
        val movingClock = MovingClock(NOW)
        given(source.openNotices()).willReturn(emptyList())
        given(source.standingHolds()).willReturn(listOf(standingHoldSince(NOW.minusSeconds(120))))
        bind(movingClock)
        assertEquals(120.0, gaugeValue(HOLD_AGE_METRIC))

        movingClock.advance(Duration.ofHours(1))
        given(source.standingHolds()).willThrow(IllegalStateException("the connection was refused"))

        assertDoesNotThrow { assertEquals(120.0, gaugeValue(HOLD_AGE_METRIC)) }
    }
}

class AgeGaugesEndpointTest : ApiTest() {
    @Test
    fun `answers both age gauges at the prometheus endpoint`() {
        val result = request("GET", "/actuator/prometheus", key = null)

        assertEquals(200, result.response.status, result.response.contentAsString)
        val lines = result.response.contentAsString.lines()
        assertTrue(lines.any { it.startsWith("$RETURN_NOTICE_AGE_METRIC ") }, "no line for $RETURN_NOTICE_AGE_METRIC")
        assertTrue(lines.any { it.startsWith("$HOLD_AGE_METRIC ") }, "no line for $HOLD_AGE_METRIC")
    }
}

private class MovingClock(private var at: Instant) : Clock() {
    fun advance(by: Duration) {
        at = at.plus(by)
    }

    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = at
}
