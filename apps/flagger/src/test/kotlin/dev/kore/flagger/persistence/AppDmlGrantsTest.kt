package dev.kore.flagger.persistence

import dev.kore.flagger.support.TestDatabase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.postgresql.ds.PGSimpleDataSource
import java.sql.Connection
import java.sql.DriverManager
import java.sql.SQLException
import java.util.UUID

class AppDmlGrantsTest {
    private val at = "2026-12-18T10:00:00Z"

    private val expectedGrants = listOf(
        "audiences DELETE", "audiences INSERT", "audiences SELECT", "audiences UPDATE",
        "changes INSERT", "changes SELECT",
        "flags INSERT", "flags SELECT", "flags UPDATE",
        "hold_all_periods INSERT", "hold_all_periods SELECT", "hold_all_periods UPDATE",
        "hold_ceilings INSERT", "hold_ceilings SELECT",
        "holds INSERT", "holds SELECT", "holds UPDATE",
        "stage_records INSERT", "stage_records SELECT",
    )

    @Test
    fun `app_dml runs each statement the code runs on the seven tables`() {
        val app = "app-" + UUID.randomUUID().toString().take(8)
        superuser().use { it.createStatement().use { st -> st.execute("DELETE FROM hold_all_periods") } }
        TestDatabase.appDmlConnection().use { conn ->
            conn.autoCommit = false
            try {
                codeStatements(app).forEach { sql ->
                    try {
                        conn.createStatement().use { it.execute(sql) }
                    } catch (error: SQLException) {
                        throw AssertionError("app_dml could not run: $sql (SQLSTATE ${error.sqlState}: ${error.message})", error)
                    }
                }
            } finally {
                conn.rollback()
            }
        }
    }

    @Test
    fun `app_dml is refused UPDATE, DELETE and TRUNCATE on changes and stage_records`() {
        assertRefused(
            listOf(
                "UPDATE changes SET reason = 'edited'",
                "DELETE FROM changes",
                "TRUNCATE changes",
                "UPDATE stage_records SET verdict = 'refuted'",
                "DELETE FROM stage_records",
                "TRUNCATE stage_records",
            ),
        )
    }

    @Test
    fun `app_dml is refused DELETE on flags, holds, hold_ceilings and hold_all_periods`() {
        assertRefused(
            listOf(
                "DELETE FROM flags",
                "DELETE FROM holds",
                "DELETE FROM hold_ceilings",
                "DELETE FROM hold_all_periods",
            ),
        )
    }

    @Test
    fun `app_dml is refused TRUNCATE on all seven tables`() {
        assertRefused(
            listOf("flags", "audiences", "changes", "stage_records", "holds", "hold_ceilings", "hold_all_periods")
                .map { "TRUNCATE $it" },
        )
    }

    @Test
    fun `app_dml is refused CREATE TABLE and DROP TABLE on changes`() {
        assertRefused(listOf("CREATE TABLE app_dml_probe (id integer)", "DROP TABLE changes"))
    }

    @Test
    fun `app_dml holds exactly the table rights of the migration`() {
        val held = superuser().use { it.column("SELECT table_name || ' ' || privilege_type FROM information_schema.role_table_grants WHERE grantee = 'app_dml'") }
        assertEquals(expectedGrants.sorted(), held.sorted())
    }

    @Test
    fun `a database without the app_dml role skips the grants and says so in a notice`() {
        val fresh = TestDatabase.startContainer()
        try {
            migrate(
                PGSimpleDataSource().also {
                    it.setUrl(fresh.jdbcUrl)
                    it.user = fresh.username
                    it.password = fresh.password
                },
            )
            DriverManager.getConnection(fresh.jdbcUrl, fresh.username, fresh.password).use { conn ->
                val notices = conn.createStatement().use { st ->
                    st.execute(migrationText())
                    generateSequence(st.warnings) { it.nextWarning }.map { it.message }.toList()
                }
                assertTrue(notices.contains(SKIPPED_NOTICE), "The migration did not raise the notice. Notices: $notices")
                assertEquals(listOf("0"), conn.column("SELECT count(*)::text FROM information_schema.role_table_grants WHERE grantee = 'app_dml'"))
                assertEquals(listOf("0"), conn.column("SELECT count(*)::text FROM pg_roles WHERE rolname = 'app_dml'"))
            }
        } finally {
            fresh.stop()
        }
    }

    @Test
    fun `the triggers that refuse edits to changes and stage_records stay`() {
        val names = superuser().use {
            it.column("SELECT tgname FROM pg_trigger WHERE tgname IN ('changes_refuse_row_edit', 'stage_records_refuse_row_edit') ORDER BY tgname")
        }
        assertEquals(listOf("changes_refuse_row_edit", "stage_records_refuse_row_edit"), names)
    }

    private fun codeStatements(app: String): List<String> = listOf(
        "INSERT INTO flags (app, flag, kind, source, owner, safety_pattern, expires_on, digest, stage, revision, declared_at, stage_clock_starts_at, max_percentage) " +
            "VALUES ('$app', 'screen', 'staged', 'file', 'owner', 'feature-flagged', '2027-01-01', 'digest', 0, 1, '$at', NULL, 100)",
        "UPDATE flags SET percentage = 5 WHERE app = '$app' AND flag = 'screen'",
        "UPDATE flags SET stage = 1, revision = 2, stage_clock_starts_at = '$at' WHERE app = '$app' AND flag = 'screen'",
        "SELECT max_percentage FROM flags WHERE app = '$app' AND flag = 'screen' FOR UPDATE",
        "INSERT INTO audiences (app, flag, kind, subject_ref, ends_at, is_test_user, added_by, added_at) " +
            "VALUES ('$app', 'screen', 'user', sha256(convert_to('$app', 'UTF8')), '2027-01-01T00:00:00Z', false, 'owner', '$at')",
        "UPDATE audiences SET ends_at = LEAST(ends_at, '2026-12-19T00:00:00Z') WHERE app = '$app' AND flag = 'screen'",
        "DELETE FROM audiences WHERE app = '$app' AND flag = 'screen' AND kind = 'user'",
        "INSERT INTO changes (app, flag, kind, at, actor, role, reason, proof, audience_count, from_stage, to_stage, revision_after, " +
            "idempotency_key, request_hash, response_status, response, prev_hash, row_hash, lane) " +
            "VALUES ('$app', 'screen', 'declare', '$at', 'owner', 'admin', 'reason', NULL, NULL, NULL, NULL, 1, " +
            "'$app-key', 'hash', 200, '{}', NULL, sha256(convert_to('$app', 'UTF8')), NULL)",
        "SELECT count(*) FROM changes WHERE app = '$app'",
        "INSERT INTO stage_records (app, flag, stage, digest, verdict, source, reference, treated_users, treated_bad_users, " +
            "control_users, control_bad_users, recorded_at) " +
            "VALUES ('$app', 'screen', 0, 'digest', 'confirmed', 'live-run', 'reference', 10, 0, 10, 0, '$at')",
        "SELECT count(*) FROM stage_records WHERE app = '$app'",
        "INSERT INTO holds (scope, standing, since, source_url, checked_at) VALUES ('all', false, '$at', 'reason', '$at') " +
            "ON CONFLICT (scope) DO UPDATE SET standing = EXCLUDED.standing, since = EXCLUDED.since, " +
            "source_url = EXCLUDED.source_url, checked_at = EXCLUDED.checked_at",
        "SELECT standing, since, source_url FROM holds WHERE scope = 'all' FOR SHARE",
        "UPDATE holds SET checked_at = '$at' WHERE scope = 'all'",
        "INSERT INTO hold_all_periods (since, ended_at, source_url) VALUES ('$at', NULL, 'reason') ON CONFLICT (since) DO NOTHING",
        "UPDATE hold_all_periods SET ended_at = '2026-12-18T11:00:00Z' WHERE since = '$at' AND ended_at IS NULL",
        "SELECT since, ended_at FROM hold_all_periods",
        "INSERT INTO hold_ceilings (since, app, flag, ceiling, digest, percentage) " +
            "SELECT '$at', f.app, f.flag, 0, f.digest, f.percentage FROM changes c, flags f " +
            "WHERE c.app = '$app' AND f.app = '$app' ON CONFLICT DO NOTHING",
        "SELECT ceiling, digest, percentage FROM hold_ceilings WHERE app = '$app'",
        "SELECT pg_advisory_xact_lock(hashtext('$app'))",
    )

    private fun assertRefused(statements: List<String>) {
        TestDatabase.appDmlConnection().use { conn ->
            statements.forEach { sql ->
                val error = assertThrows(SQLException::class.java) { conn.createStatement().use { it.execute(sql) } }
                assertEquals("42501", error.sqlState, sql)
            }
        }
    }

    private fun migrationText(): String =
        requireNotNull(javaClass.getResource(MIGRATION)) {
            "No file $MIGRATION on the classpath. Add the migration under apps/flagger/src/main/resources/db/migration."
        }.readText()

    private fun superuser(): Connection {
        check(TestDatabase.migrated) { "The shared test database did not migrate. Read the Flyway error in the test output." }
        return TestDatabase.dataSource().connection
    }

    private fun Connection.column(sql: String): List<String> =
        createStatement().use { st ->
            st.executeQuery(sql).use { rs -> generateSequence { if (rs.next()) rs.getString(1) else null }.toList() }
        }

    private companion object {
        const val MIGRATION = "/db/migration/V21__grant_the_table_rights_to_app_dml.sql"
        const val SKIPPED_NOTICE =
            "The role app_dml does not exist. The grants of changes, stage_records, flags, audiences, holds, hold_ceilings and hold_all_periods to app_dml are skipped."
    }
}
