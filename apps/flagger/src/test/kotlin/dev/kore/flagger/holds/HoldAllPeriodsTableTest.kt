package dev.kore.flagger.holds

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime

class HoldAllPeriodsTableTest : ApiTest() {
    @BeforeEach
    fun emptyPeriods() {
        jdbc.sql("DELETE FROM hold_all_periods").update()
    }

    @Test
    fun `the table holds the columns since, ended_at and source_url`() {
        val columns =
            jdbc.sql(
                "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'hold_all_periods' ORDER BY ordinal_position",
            ).query(String::class.java).list()

        assertEquals(listOf("since", "ended_at", "source_url"), columns)
    }

    @Test
    fun `a second open period fails and writes no row`() {
        insertPeriod(since = "2026-12-17T10:00:00Z", endedAt = null)

        assertThrows(Exception::class.java) {
            insertPeriod(since = "2026-12-17T11:00:00Z", endedAt = null)
        }

        assertEquals(1, periodCount())
    }

    @Test
    fun `an end before the start fails the check`() {
        assertThrows(Exception::class.java) {
            insertPeriod(since = "2026-12-17T11:00:00Z", endedAt = "2026-12-17T10:00:00Z")
        }

        assertEquals(0, periodCount())
    }

    private fun insertPeriod(since: String, endedAt: String?) {
        jdbc.sql("INSERT INTO hold_all_periods (since, ended_at, source_url) VALUES (:since, CAST(:endedAt AS timestamptz), :url)")
            .param("since", OffsetDateTime.parse(since))
            .param("endedAt", endedAt?.let { OffsetDateTime.parse(it) })
            .param("url", URL)
            .update()
    }

    private fun periodCount(): Int = jdbc.sql("SELECT count(*) FROM hold_all_periods").query(Int::class.java).single()

    companion object {
        const val URL = "https://github.com/corekraft/kore/issues/1923#issuecomment-1"
    }
}
