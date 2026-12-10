package dev.kore.bff.migration

import dev.kore.bff.session.SessionSchema
import org.flywaydb.core.api.FlywayException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.util.concurrent.Callable
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

@EnabledIfEnvironmentVariable(named = "KOTLIN_BFF_POSTGRES_TESTS", matches = "true")
class MigratePostgresTest {
    private val container: PostgreSQLContainer by lazy {
        PostgreSQLContainer(DockerImageName.parse(IMAGE).asCompatibleSubstituteFor("postgres"))
            .apply { start() }
    }

    private val counter = AtomicInteger()

    private fun settingsFor(database: String): MigrationSettings =
        MigrationSettings(
            host = container.host,
            port = container.firstMappedPort,
            database = database,
            username = container.username,
            password = container.password,
            sslMode = "disable",
        )

    private fun emptyDatabase(): MigrationSettings {
        val name = "bff_${counter.incrementAndGet()}"
        settingsFor(container.databaseName).dataSource().connection.use { connection ->
            connection.createStatement().use { it.executeUpdate("CREATE DATABASE $name") }
        }
        return settingsFor(name)
    }

    private fun MigrationSettings.count(sql: String): Int =
        dataSource().connection.use { connection ->
            connection.createStatement().use { statement ->
                statement.executeQuery(sql).use {
                    it.next()
                    it.getInt(1)
                }
            }
        }

    @Test
    fun `creates both session tables on an empty PostgreSQL database`() {
        val database = emptyDatabase()

        migrate(database)

        assertEquals(2, database.count(SESSION_TABLES_SQL))
    }

    @Test
    fun `creates the two indexes the app start names, and both are valid`() {
        val database = emptyDatabase()

        migrate(database)

        assertEquals(2, database.count(VALID_INDEXES_SQL))
    }

    @Test
    fun `the app start after the migrations creates nothing, so the tables and indexes stay as the migrations left them`() {
        val database = emptyDatabase()

        migrate(database)
        SessionSchema(database.dataSource()).create()

        assertEquals(2, database.count(SESSION_TABLES_SQL))
        assertEquals(2, database.count(VALID_INDEXES_SQL))
        assertEquals(2, database.count("SELECT COUNT(*) FROM schema_migrations WHERE success"))
    }

    @Test
    fun `a second run on a migrated database changes nothing and records each migration once`() {
        val database = emptyDatabase()

        migrate(database)
        migrate(database)

        assertEquals(2, database.count("SELECT COUNT(*) FROM schema_migrations WHERE success"))
    }

    @Test
    fun `eight runs that start at the same moment all succeed and leave both tables and both indexes`() {
        val database = emptyDatabase()
        val runs = 8
        val barrier = CyclicBarrier(runs)
        val pool = Executors.newFixedThreadPool(runs)
        try {
            val results = (1..runs).map {
                pool.submit(
                    Callable {
                        barrier.await()
                        migrate(database)
                    },
                )
            }
            results.forEach { it.get() }
        } finally {
            pool.shutdownNow()
        }

        assertEquals(2, database.count(SESSION_TABLES_SQL))
        assertEquals(2, database.count(VALID_INDEXES_SQL))
        assertEquals(2, database.count("SELECT COUNT(*) FROM schema_migrations WHERE success"))
    }

    @Test
    fun `lets Flyway's refusal of a database with only unrelated tables propagate, without the session recovery`() {
        val database = emptyDatabase()
        database.dataSource().connection.use { connection ->
            connection.createStatement().use { it.executeUpdate("CREATE TABLE unrelated (id INT)") }
        }

        val refusal = assertThrows(FlywayException::class.java) { migrate(database) }

        assertNotEquals(RECOVERY, refusal.message)
        assertEquals(0, database.count(SCHEMA_HISTORY_TABLE_SQL))
    }

    @Test
    fun `refuses a database that the app already started against, names the recovery, and records no history`() {
        val database = emptyDatabase()
        SessionSchema(database.dataSource()).create()

        val refusal = assertThrows(IllegalStateException::class.java) { migrate(database) }

        assertEquals(RECOVERY, refusal.message)
        assertEquals(0, database.count(SCHEMA_HISTORY_TABLE_SQL))
    }

    @Test
    fun `a session build that a lock stopped is refused on rerun with the recovery steps, and the steps let the migrate command finish`() {
        val database = emptyDatabase()
        failedBuildWithBlocker(database)

        val rerun = assertThrows(IllegalStateException::class.java) { migrate(database) }
        assertEquals(FAILED_BUILD_RECOVERY, rerun.message)

        database.execute(*FAILED_BUILD_STEPS.toTypedArray())
        migrate(database)

        assertEquals(2, database.count(VALID_INDEXES_SQL))
        assertEquals(2, database.count("SELECT COUNT(*) FROM schema_migrations WHERE success"))
        assertEquals(0, database.count("SELECT COUNT(*) FROM schema_migrations WHERE NOT success"))
    }

    @Test
    fun `a failed migration left in the history is refused with the recovery steps, not Flyway's repair advice`() {
        val database = emptyDatabase()
        failedBuildWithBlocker(database)
        database.execute(*FAILED_BUILD_STEPS.take(2).toTypedArray())

        val refusal = assertThrows(IllegalStateException::class.java) { migrate(database) }

        assertEquals(FAILED_BUILD_RECOVERY, refusal.message)
        assertEquals(1, database.count("SELECT COUNT(*) FROM schema_migrations WHERE NOT success"))
    }

    @Test
    fun `an INVALID session index is refused before Flyway runs, even when the failed row was deleted by hand`() {
        val database = emptyDatabase()
        failedBuildWithBlocker(database)
        database.execute(FAILED_BUILD_STEPS.last())

        val refusal = assertThrows(IllegalStateException::class.java) { migrate(database) }

        assertEquals(FAILED_BUILD_RECOVERY, refusal.message)
        assertEquals(1, database.count("SELECT COUNT(*) FROM schema_migrations WHERE success"))
        assertEquals(0, database.count("SELECT COUNT(*) FROM schema_migrations WHERE NOT success"))
    }

    @Test
    fun `the INVALID check a second run makes does not refuse a session index that a build still lists in progress`() {
        val database = emptyDatabase()
        flywayConfiguration(database).target("1").load().migrate()
        val blocker = database.dataSource().connection
        val build = Executors.newSingleThreadExecutor()
        try {
            blocker.autoCommit = false
            blocker.createStatement().use {
                it.executeUpdate("INSERT INTO spring_session VALUES ('p1','s1',1,1,1800,2000,'user')")
            }
            val firstRun = build.submit(Callable { runCatching { migrate(database) } })
            awaitIndexBuildInProgress(database)

            assertEquals(emptyList<String>(), database.invalidSessionIndexes())

            blocker.rollback()
            firstRun.get()
        } finally {
            blocker.close()
            build.shutdownNow()
        }
    }

    private fun awaitIndexBuildInProgress(database: MigrationSettings) {
        val deadline = System.nanoTime() + BUILD_START_TIMEOUT_NANOS
        while (database.count(PROGRESS_SQL) == 0) {
            check(System.nanoTime() < deadline) {
                "no session index build appeared in pg_stat_progress_create_index within 4 seconds; the build did not start"
            }
            Thread.sleep(50)
        }
    }

    @Test
    fun `a spring_session table in another schema does not turn Flyway's refusal into the session recovery`() {
        val database = emptyDatabase()
        database.execute(
            "CREATE SCHEMA other",
            "CREATE TABLE other.spring_session (id INT)",
            "CREATE TABLE unrelated (id INT)",
        )

        val refusal = assertThrows(FlywayException::class.java) { migrate(database) }

        assertNotEquals(RECOVERY, refusal.message)
        assertEquals(0, database.count(SCHEMA_HISTORY_TABLE_SQL))
    }

    private fun MigrationSettings.execute(vararg statements: String) {
        dataSource().connection.use { connection ->
            connection.createStatement().use { statement ->
                statements.forEach { statement.execute(it) }
            }
        }
    }

    private fun failedBuildWithBlocker(database: MigrationSettings) {
        flywayConfiguration(database).target("1").load().migrate()
        val blocker = database.dataSource().connection
        try {
            blocker.autoCommit = false
            blocker.createStatement().use {
                it.executeUpdate("INSERT INTO spring_session VALUES ('p1','s1',1,1,1800,2000,'user')")
            }
            val refusal = assertThrows(FlywayException::class.java) { migrate(database) }
            assertNotEquals(FAILED_BUILD_RECOVERY, refusal.message)
        } finally {
            blocker.rollback()
            blocker.close()
        }
    }

    private companion object {
        const val SCHEMA_HISTORY_TABLE_SQL =
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'schema_migrations'"

        const val SESSION_TABLES_SQL =
            "SELECT COUNT(*) FROM information_schema.tables " +
                "WHERE table_name IN ('spring_session', 'spring_session_attributes')"

        const val PROGRESS_SQL = "SELECT COUNT(*) FROM pg_stat_progress_create_index"

        const val BUILD_START_TIMEOUT_NANOS = 4_000_000_000L

        const val VALID_INDEXES_SQL =
            "SELECT COUNT(*) FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid " +
                "WHERE c.relname IN ('spring_session_ix2', 'spring_session_ix3') AND i.indisvalid"

        const val IMAGE =
            "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9"
    }
}
