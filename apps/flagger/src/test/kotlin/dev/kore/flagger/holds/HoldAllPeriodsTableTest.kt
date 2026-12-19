package dev.kore.flagger.holds

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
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
    fun `the hold tables keep none of the three checks that moved to Kotlin`() {
        val checks =
            jdbc.sql(
                "SELECT conname FROM pg_constraint WHERE conrelid IN ('holds'::regclass, 'hold_ceilings'::regclass, 'hold_all_periods'::regclass) AND contype = 'c'",
            ).query(String::class.java).list()

        assertEquals(emptyList<String>(), checks.filter { it in MOVED_CHECKS })
    }

    @Test
    fun `the open period index stays as the guard against a second open period`() {
        val indexes = jdbc.sql("SELECT indexname FROM pg_indexes WHERE tablename = 'hold_all_periods'").query(String::class.java).list()

        assertTrue("hold_all_periods_one_open" in indexes, indexes.toString())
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
        val MOVED_CHECKS = listOf("holds_scope_known", "hold_ceilings_not_negative", "hold_all_periods_end_not_before_start")
    }
}
