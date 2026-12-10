package dev.kore.bff.migration

import org.flywaydb.core.api.FlywayException
import org.flywaydb.database.postgresql.PostgreSQLConfigurationExtension
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class MigrateTest {
    private val settings = MigrationSettings(
        host = "db.example",
        port = 5432,
        database = "bff",
        username = "owner",
        password = "test-only-password-value",
        sslMode = "require",
    )

    private val configuration = flywayConfiguration(settings)

    @Test
    fun `keeps the migration history in schema_migrations and reads the migrations from db migration`() {
        assertEquals("schema_migrations", configuration.table)
        assertEquals(listOf("classpath:db/migration"), configuration.locations.map { it.descriptor })
    }

    @Test
    fun `sets a lock timeout and a statement timeout on each connection, so no migration file needs a SET line`() {
        assertEquals("SET lock_timeout = '5s'; SET statement_timeout = '60s'", configuration.initSql)
    }

    @Test
    fun `takes no transactional lock, so a concurrent index build cannot hang on it`() {
        val extension = configuration.pluginRegister.getPlugin(PostgreSQLConfigurationExtension::class.java)
        assertFalse(extension.isTransactionalLock)
    }

    @Test
    fun `never baselines a database that already holds tables`() {
        assertFalse(configuration.isBaselineOnMigrate)
    }

    @Test
    fun `turns Flyway's refusal of a database the app already started against into the README recovery, not its baseline advice`() {
        val refusal = recoveryFor(
            FlywayException(
                "Found non-empty schema(s) \"public\" but no schema history table. " +
                    "Use baseline() or set baselineOnMigrate to true to initialize the schema history table with baseline on migrate.",
            ),
        ) { true }

        assertEquals(RECOVERY, refusal?.message)
    }

    @Test
    fun `lets Flyway's refusal of a database with only unrelated tables propagate, since no session table needs a drop`() {
        assertNull(
            recoveryFor(
                FlywayException(
                    "Found non-empty schema(s) \"public\" but no schema history table. " +
                        "Use baseline() or set baselineOnMigrate to true to initialize the schema history table with baseline on migrate.",
                ),
            ) { false },
        )
    }

    @Test
    fun `lets every other Flyway failure propagate unchanged`() {
        assertNull(recoveryFor(FlywayException("Validate failed: Migration checksum mismatch")) { true })
    }
}
