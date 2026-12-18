package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class StageRecordsTableTest : ApiTest() {
    @Test
    fun `an UPDATE, a DELETE and a TRUNCATE on stage_records fail`() {
        declareFlag("screen")
        insertStageRecord("screen")

        listOf(
            "UPDATE stage_records SET verdict = 'refuted' WHERE app = '$app'",
            "DELETE FROM stage_records WHERE app = '$app'",
            "TRUNCATE stage_records",
        ).forEach { sql ->
            val error = assertThrows(Exception::class.java) { jdbc.sql(sql).update() }
            assertEquals(
                true,
                generateSequence<Throwable>(error) { it.cause }.any {
                    it.message.orEmpty().contains("stage_records only accepts inserts") &&
                        it.message.orEmpty().contains("Insert a new row to record a change.")
                },
                sql,
            )
        }
        assertEquals(1, jdbc.sql("SELECT count(*) FROM stage_records WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    @Test
    fun `the table exists after the migration and holds no subject column`() {
        val tables =
            jdbc.sql(
                "SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'stage_records'",
            ).query(Int::class.java).single()
        assertEquals(1, tables)

        val subjectColumns =
            jdbc.sql(
                "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'stage_records' AND column_name LIKE '%subject%'",
            ).query(String::class.java).list()
        assertEquals(emptyList<String>(), subjectColumns)
    }

    @Test
    fun `the table has the source and reference columns, and an insert with another source fails`() {
        declareFlag("screen")

        val columns =
            jdbc.sql(
                "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'stage_records' AND column_name IN ('source', 'reference') ORDER BY column_name",
            ).query(String::class.java).list()
        assertEquals(listOf("reference", "source"), columns)

        val error = assertThrows(Exception::class.java) { insertStageRecord("screen", source = "other") }

        assertEquals(
            true,
            generateSequence<Throwable>(error) { it.cause }.any { it.message.orEmpty().contains("stage_records_source_known") },
            error.message,
        )
        assertEquals(0, jdbc.sql("SELECT count(*) FROM stage_records WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    private fun insertStageRecord(flag: String, source: String = "live-run") {
        jdbc.sql(
            """
            INSERT INTO stage_records (app, flag, stage, digest, verdict, treated_users, treated_bad_users, control_users, control_bad_users, source, reference, recorded_at)
            VALUES (:app, :flag, 0, 'sha256:aaa', 'confirmed', 1, 0, 1, 0, :source, 'run-0001', now())
            """.trimIndent(),
        ).param("app", app).param("flag", flag).param("source", source).update()
    }
}
