package dev.kore.flagger.changes

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import dev.kore.flagger.support.TestDatabase
import dev.kore.flagger.support.withTriggersOff
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.sql.Connection
import java.sql.SQLException
import java.time.OffsetDateTime
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors

class ChangesTableTest : ApiTest() {
    @Autowired
    private lateinit var log: ChangeLog

    @Test
    fun `an UPDATE, a DELETE and a TRUNCATE on changes fail`() {
        declareFlag("screen")

        listOf(
            "UPDATE changes SET reason = 'edited' WHERE app = '$app'",
            "DELETE FROM changes WHERE app = '$app'",
            "TRUNCATE changes",
        ).forEach { sql ->
            val error = assertThrows(Exception::class.java) { jdbc.sql(sql).update() }
            assertEquals(true, generateSequence<Throwable>(error) { it.cause }.any { it.message.orEmpty().contains("changes only accepts inserts") }, sql)
        }
        assertEquals(1, jdbc.sql("SELECT count(*) FROM changes WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    @Test
    fun `a role with INSERT and SELECT only is refused UPDATE, DELETE and TRUNCATE on changes with SQLSTATE 42501`() {
        declareFlag("screen")
        val password = TestDatabase.createRole(appendOnlyRole, "GRANT SELECT, INSERT ON changes, stage_records TO $appendOnlyRole")

        TestDatabase.connectionAs(appendOnlyRole, password).use { conn ->
            assertEquals(1, countChangesAs(conn))
            insertProbeRowAndRollBack(conn)

            listOf(
                "UPDATE changes SET reason = 'edited' WHERE app = '$app'",
                "DELETE FROM changes WHERE app = '$app'",
                "TRUNCATE changes",
            ).forEach { sql ->
                val error = assertThrows(SQLException::class.java) { conn.createStatement().use { it.executeUpdate(sql) } }
                assertEquals("42501", error.sqlState, sql)
                assertEquals(true, error.message.orEmpty().contains("permission denied for table changes"), sql)
                assertEquals(false, error.message.orEmpty().contains("only accepts inserts"), sql)
            }
        }
        assertEquals(1, jdbc.sql("SELECT count(*) FROM changes WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    @Test
    fun `the chain checks clean after writes, and a direct write breaks it and the check finds it`() {
        declareFlag("screen")
        nameUser("screen", "user-a", 1)
        assertNull(log.firstBrokenRow())

        val id = jdbc.sql("SELECT id FROM changes WHERE app = :app AND kind = 'audience'").param("app", app).query(Long::class.java).single()
        val tamper = { reason: String ->
            jdbc.sql("ALTER TABLE changes DISABLE TRIGGER USER").update()
            jdbc.sql("UPDATE changes SET reason = :reason WHERE id = :id").param("reason", reason).param("id", id).update()
            jdbc.sql("ALTER TABLE changes ENABLE TRIGGER USER").update()
        }
        val original = jdbc.sql("SELECT reason FROM changes WHERE id = :id").param("id", id).query(String::class.java).single()
        tamper("rewritten later")
        try {
            assertEquals(id, log.firstBrokenRow())
        } finally {
            tamper(original)
        }
        assertNull(log.firstBrokenRow())
    }

    @Test
    fun `the chain covers the stored response and its status`() {
        declareFlag("screen")
        val id = jdbc.sql("SELECT id FROM changes WHERE app = :app").param("app", app).query(Long::class.java).single()
        val original = jdbc.sql("SELECT response, response_status FROM changes WHERE id = :id").param("id", id).query { rs, _ -> rs.getString(1) to rs.getInt(2) }.single()
        fun tamper(response: String, status: Int) {
            jdbc.sql("ALTER TABLE changes DISABLE TRIGGER USER").update()
            jdbc.sql("UPDATE changes SET response = :r, response_status = :s WHERE id = :id").param("r", response).param("s", status).param("id", id).update()
            jdbc.sql("ALTER TABLE changes ENABLE TRIGGER USER").update()
        }
        try {
            tamper("{}", original.second)
            assertEquals(id, log.firstBrokenRow())
            tamper(original.first, 500)
            assertEquals(id, log.firstBrokenRow())
        } finally {
            tamper(original.first, original.second)
        }
        assertNull(log.firstBrokenRow())
    }

    @Test
    fun `the triggers on changes stay on when the action throws`() {
        assertThrows(IllegalStateException::class.java) {
            jdbc.withTriggersOff("changes") { throw IllegalStateException("boom") }
        }

        val states =
            jdbc.sql(
                "SELECT tgenabled FROM pg_trigger WHERE tgrelid = 'changes'::regclass AND tgname IN ('changes_refuse_row_edit', 'changes_refuse_truncate') ORDER BY tgname",
            ).query { rs, _ -> rs.getString("tgenabled") }.list()
        assertEquals(listOf("O", "O"), states)
    }

    @Test
    fun `two writers in parallel keep one chain`() {
        val pool = Executors.newFixedThreadPool(8)
        val barrier = CyclicBarrier(8)
        val results =
            (1..8).map { n ->
                pool.submit(Callable { barrier.await(); declareFlag("flag-$n").status() })
            }.map { it.get() }
        pool.shutdown()

        assertEquals(List(8) { 201 }, results)
        assertNull(log.firstBrokenRow())
        val heads = jdbc.sql("SELECT count(*) FROM changes WHERE prev_hash IS NULL").query(Int::class.java).single()
        assertEquals(1, heads)
        assertNotNull(jdbc.sql("SELECT row_hash FROM changes ORDER BY id DESC LIMIT 1").query { rs, _ -> rs.getBytes(1) }.single())
    }

    @Test
    fun `no table other than audiences holds a subject`() {
        declareFlag("screen")
        passTheStageMinimum()
        nameUser("screen", "user-needle-91", 1)
        advance("screen", 2)
        evaluate("screen", "user-needle-91", key = APP_KEY)

        val columns =
            jdbc.sql(
                "SELECT table_name FROM information_schema.columns WHERE table_schema = current_schema() AND column_name LIKE '%subject%'",
            ).query(String::class.java).list()
        assertEquals(listOf("audiences"), columns)
        listOf("flags", "changes").forEach { table ->
            val text = jdbc.sql("SELECT coalesce(string_agg(row_to_json(t)::text, ''), '') FROM $table t").query(String::class.java).single()
            assertEquals(false, text.contains("user-needle-91"), table)
        }
    }

    @Test
    fun `a row whose time has sub-millisecond digits keeps the chain clean`() {
        log.append(
            ChangeRow(
                app = app,
                flag = "screen",
                kind = "declare",
                at = OffsetDateTime.parse("2027-01-31T10:00:00.123999600Z"),
                caller = Caller("chain-test-agent", Role.PLATFORM_AGENT, null),
                reason = "record a time that rounds across a millisecond",
                proofJson = null,
                audienceCount = null,
                fromStage = null,
                toStage = null,
                revisionAfter = 1,
                idempotencyKey = "sub-millisecond-${UUID.randomUUID()}",
                requestHash = "sub-millisecond",
                responseStatus = 201,
                responseJson = "{}",
            ),
        )

        assertNull(log.firstBrokenRow())
    }

    private val appendOnlyRole = "append_only_probe"

    private fun countChangesAs(conn: Connection): Int =
        conn.prepareStatement("SELECT count(*) FROM changes WHERE app = ?").use { select ->
            select.setString(1, app)
            select.executeQuery().use { rs ->
                rs.next()
                rs.getInt(1)
            }
        }

    private fun insertProbeRowAndRollBack(conn: Connection) {
        conn.autoCommit = false
        conn.prepareStatement(
            """
            INSERT INTO changes (app, flag, kind, at, actor, role, reason, revision_after, idempotency_key, request_hash, response_status, response, row_hash)
            VALUES (?, 'screen', 'declare', now(), 'probe', 'app', 'control row', 1, 'probe-key', 'probe', 201, '{}', ?)
            """.trimIndent(),
        ).use { insert ->
            insert.setString(1, app)
            insert.setBytes(2, ByteArray(32))
            assertEquals(1, insert.executeUpdate())
        }
        conn.rollback()
        conn.autoCommit = true
    }
}
