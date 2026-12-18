package dev.kore.flagger.holds

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime

class PausedSecondsTest {
    private val clockStart = at("2026-12-17T10:00:00Z")
    private val eleven = at("2026-12-17T11:00:00Z")
    private val twelve = at("2026-12-17T12:00:00Z")

    @Test
    fun `an open period counts up to now`() {
        val seconds = pausedSeconds(listOf(clockStart to null), clockStart = clockStart, now = eleven)

        assertEquals(3600L, seconds)
    }

    @Test
    fun `a period that began before the clock start counts only from the clock start`() {
        val seconds = pausedSeconds(
            listOf(at("2026-12-17T09:00:00Z") to eleven),
            clockStart = clockStart,
            now = twelve,
        )

        assertEquals(3600L, seconds)
    }

    @Test
    fun `a period that ended before the clock start counts nothing`() {
        val seconds = pausedSeconds(
            listOf(at("2026-12-17T08:00:00Z") to at("2026-12-17T09:00:00Z")),
            clockStart = clockStart,
            now = twelve,
        )

        assertEquals(0L, seconds)
    }

    @Test
    fun `two overlapping periods count each second once`() {
        val seconds = pausedSeconds(
            listOf(clockStart to eleven, at("2026-12-17T10:30:00Z") to twelve),
            clockStart = clockStart,
            now = twelve,
        )

        assertEquals(7200L, seconds)
    }

    @Test
    fun `the periods from ten to eleven and from eleven to twelve give 7200 seconds`() {
        val seconds = pausedSeconds(
            listOf(clockStart to eleven, eleven to twelve),
            clockStart = clockStart,
            now = twelve,
        )

        assertEquals(7200L, seconds)
    }

    @Test
    fun `a part of a second is dropped`() {
        val seconds = pausedSeconds(
            listOf(clockStart to clockStart.plusNanos(1_500_000_000L)),
            clockStart = clockStart,
            now = twelve,
        )

        assertEquals(1L, seconds)
    }

    private fun at(text: String): OffsetDateTime = OffsetDateTime.parse(text)
}
