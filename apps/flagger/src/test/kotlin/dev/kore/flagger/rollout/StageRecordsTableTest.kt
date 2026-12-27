package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.support.TestDatabase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.sql.Connection
import java.sql.SQLException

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
    fun `a role with INSERT and SELECT only is refused UPDATE, DELETE and TRUNCATE on stage_records with SQLSTATE 42501`() {
        declareFlag("screen")
        insertStageRecord("screen")
        val password = TestDatabase.createRole(appendOnlyRole, "GRANT SELECT, INSERT ON stage_records TO $appendOnlyRole")

        TestDatabase.connectionAs(appendOnlyRole, password).use { conn ->
            assertEquals(1, countStageRecordsAs(conn))
            insertProbeRecordAndRollBack(conn)

            listOf(
                "UPDATE stage_records SET verdict = 'refuted' WHERE app = '$app'",
                "DELETE FROM stage_records WHERE app = '$app'",
                "TRUNCATE stage_records",
            ).forEach { sql ->
                val error = assertThrows(SQLException::class.java) { conn.createStatement().use { it.executeUpdate(sql) } }
                assertEquals("42501", error.sqlState, sql)
                assertEquals(true, error.message.orEmpty().contains("permission denied for table stage_records"), sql)
                assertEquals(false, error.message.orEmpty().contains("only accepts inserts"), sql)
            }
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
    fun `the table has the source and reference columns`() {
        val columns =
            jdbc.sql(
                "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'stage_records' AND column_name IN ('source', 'reference') ORDER BY column_name",
            ).query(String::class.java).list()
        assertEquals(listOf("reference", "source"), columns)
    }

    @Test
    fun `stage_records keeps none of the four CHECKs that Kotlin now refuses`() {
        val retired = listOf(
            "stage_records_stage_known",
            "stage_records_verdict_known",
            "stage_records_counts_in_range",
            "stage_records_source_known",
        )
        val checks =
            jdbc.sql("SELECT conname FROM pg_constraint WHERE conrelid = 'stage_records'::regclass AND contype = 'c'")
                .query(String::class.java)
                .list()

        assertEquals(emptyList<String>(), checks.filter { it in retired })
    }

    private fun insertStageRecord(flag: String) {
        jdbc.sql(
            """
            INSERT INTO stage_records (app, flag, stage, digest, verdict, treated_users, treated_bad_users, control_users, control_bad_users, source, reference, recorded_at)
            VALUES (:app, :flag, 0, 'sha256:aaa', 'confirmed', 1, 0, 1, 0, 'live-run', 'run-0001', now())
            """.trimIndent(),
        ).param("app", app).param("flag", flag).update()
    }

    private val appendOnlyRole = "append_only_probe"

    private fun countStageRecordsAs(conn: Connection): Int =
        conn.prepareStatement("SELECT count(*) FROM stage_records WHERE app = ?").use { select ->
            select.setString(1, app)
            select.executeQuery().use { rs ->
                rs.next()
                rs.getInt(1)
            }
        }

    private fun insertProbeRecordAndRollBack(conn: Connection) {
        conn.autoCommit = false
        conn.prepareStatement(
            """
            INSERT INTO stage_records (app, flag, stage, digest, verdict, treated_users, treated_bad_users, control_users, control_bad_users, source, reference, recorded_at)
            VALUES (?, 'screen', 0, 'sha256:aaa', 'confirmed', 1, 0, 1, 0, 'live-run', 'run-0001', now())
            """.trimIndent(),
        ).use { insert ->
            insert.setString(1, app)
            assertEquals(1, insert.executeUpdate())
        }
        conn.rollback()
        conn.autoCommit = true
    }
}
