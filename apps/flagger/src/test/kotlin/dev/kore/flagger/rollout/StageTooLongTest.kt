package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit

class StageTooLongTest : ApiTest() {
    @BeforeEach
    fun emptyHolds() {
        jdbc.sql("DELETE FROM hold_all_periods").update()
    }

    @AfterEach
    fun clearHolds() {
        jdbc.sql("DELETE FROM hold_all_periods").update()
    }

    @Test
    fun `a stage of 7 days minus one second advances`() {
        startStageAgo(WEEK - 1)

        assertEquals(200, advance("screen", 2).status())
        assertEquals(1, stage())
    }

    @Test
    fun `a stage of 7 days and 2 seconds gives STAGE_TOO_LONG`() {
        startStageAgo(WEEK + REFUSAL_MARGIN)

        val result = advance("screen", 2)

        assertEquals(422, result.status())
        assertEquals("STAGE_TOO_LONG", result.code())
        assertEquals(0, stage())
    }

    @Test
    fun `a stage of 8 days and 2 seconds with a closed hold of 1 day is refused`() {
        val clockStart = startStageAgo(WEEK + DAY + REFUSAL_MARGIN)
        closedHold(since = clockStart.plusSeconds(DAY), lengthSeconds = DAY)

        assertEquals("STAGE_TOO_LONG", advance("screen", 2).code())
    }

    @Test
    fun `a stage of 8 days with a closed hold of 1 day and 1 second advances`() {
        val clockStart = startStageAgo(WEEK + DAY)
        closedHold(since = clockStart.plusSeconds(DAY), lengthSeconds = DAY + 1)

        assertEquals(200, advance("screen", 2).status())
        assertEquals(1, stage())
    }

    @Test
    fun `a stage whose clock never started is refused with STAGE_TOO_SHORT and not STAGE_TOO_LONG`() {
        declareFlag("screen")
        jdbc.sql("UPDATE flags SET stage_clock_starts_at = NULL WHERE app = :app AND flag = 'screen'").param("app", app).update()
        nameUser("screen", "user-a", 1)

        val code = advance("screen", 2).code()

        assertEquals("STAGE_TOO_SHORT", code)
    }

    @Test
    fun `the refusal detail holds the stage, the clock start, the paused and the limit seconds`() {
        val clockStart = startStageAgo(WEEK + REFUSAL_MARGIN)

        val detail = advance("screen", 2).json().path("detail")

        assertEquals(0, detail.path("stage").intValue())
        assertEquals(clockStart.toInstant().toString(), detail.path("clock_starts_at").stringValue())
        assertEquals(0L, detail.path("paused_seconds").longValue())
        assertEquals(WEEK, detail.path("limit_seconds").longValue())
    }

    @Test
    fun `the refusal names the return call that the flag owner can send`() {
        startStageAgo(WEEK + REFUSAL_MARGIN)

        val message = advance("screen", 2).json().path("message").stringValue()

        assertTrue(message.contains("POST /api/v1/apps/$app/flags/screen/return"))
        assertFalse(message.contains("retry"))
    }

    @Test
    fun `counted seconds reach 7 days and stay under 7 days and 10 seconds, and retry is false`() {
        startStageAgo(WEEK + REFUSAL_MARGIN)

        val result = advance("screen", 2)
        val body = result.json()
        val counted = body.path("detail").path("counted_seconds")

        assertTrue(counted.isIntegralNumber)
        assertTrue(counted.longValue() >= WEEK)
        assertTrue(counted.longValue() < WEEK + 10)
        assertFalse(body.path("retry").booleanValue())
    }

    private fun stage(flag: String = "screen"): Int =
        jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).query(Int::class.java).single()

    private fun startStageAgo(seconds: Long): OffsetDateTime {
        declareFlag("screen")
        nameUser("screen", "user-a", 1)
        val clockStart = OffsetDateTime.ofInstant(clock.instant().truncatedTo(ChronoUnit.MICROS).minusSeconds(seconds), ZoneOffset.UTC)
        jdbc.sql("UPDATE flags SET stage_clock_starts_at = :t WHERE app = :app AND flag = 'screen'").param("t", clockStart).param("app", app).update()
        return clockStart
    }

    private fun closedHold(since: OffsetDateTime, lengthSeconds: Long) {
        jdbc.sql("INSERT INTO hold_all_periods (since, ended_at, source_url) VALUES (:s, :e, 'https://example.test/hold')")
            .param("s", since)
            .param("e", since.plusSeconds(lengthSeconds))
            .update()
    }

    companion object {
        const val DAY = 86_400L
        const val WEEK = 7 * DAY
        const val REFUSAL_MARGIN = 2L
    }
}
