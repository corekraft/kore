package dev.kore.bff.migration

import org.flywaydb.core.Flyway
import org.flywaydb.core.api.FlywayException
import org.flywaydb.core.api.configuration.FluentConfiguration

const val RECOVERY =
    "migrate refuses a database that the app already started against: its session tables exist " +
        "but schema_migrations does not. Stop the app, run " +
        "`DROP TABLE SPRING_SESSION_ATTRIBUTES, SPRING_SESSION;` on that database, then run the " +
        "migrate command again (locally: `gradle migrate` in the app's BFF folder) before the app starts again. " +
        "Signed-in users sign in again."

private const val NO_HISTORY_TABLE = "no schema history table"

const val FAILED_MIGRATION = "Detected failed migration to version"

private const val SESSION_INDEX_FAILURE = "$FAILED_MIGRATION 2 ("

val FAILED_BUILD_STEPS: List<String> = listOf(
    "DROP INDEX CONCURRENTLY IF EXISTS SPRING_SESSION_IX2;",
    "DROP INDEX CONCURRENTLY IF EXISTS SPRING_SESSION_IX3;",
    "DELETE FROM schema_migrations WHERE success = false;",
)

val FAILED_BUILD_RECOVERY: String =
    "A session migration did not finish, or left a session index INVALID. Run these steps on that database, " +
        "in order, then run the migrate command again (locally: `gradle migrate` in the app's BFF folder): " +
        FAILED_BUILD_STEPS.mapIndexed { index, step -> "${index + 1}. `$step`" }.joinToString(" ") +
        " Dropping a session index that is valid is harmless, because the migration builds it again."

private const val SESSION_TABLES_SQL =
    "SELECT COUNT(*) FROM information_schema.tables " +
        "WHERE table_schema = current_schema() AND table_name = 'spring_session'"

private const val INVALID_SESSION_INDEXES_SQL =
    "SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid " +
        "JOIN pg_namespace n ON n.oid = c.relnamespace " +
        "WHERE NOT i.indisvalid AND n.nspname = current_schema() " +
        "AND c.relname IN ('spring_session_ix2', 'spring_session_ix3') " +
        "AND NOT EXISTS (SELECT 1 FROM pg_stat_progress_create_index p WHERE p.index_relid = c.oid " +
        "AND p.datid = (SELECT d.oid FROM pg_database d WHERE d.datname = current_database())) " +
        "ORDER BY c.relname"

fun flywayConfiguration(settings: MigrationSettings): FluentConfiguration =
    Flyway.configure()
        .dataSource(settings.dataSource())
        .locations("classpath:db/migration")
        .failOnMissingLocations(true)
        .table("schema_migrations")
        .initSql("SET lock_timeout = '5s'; SET statement_timeout = '60s'")
        .configuration(mapOf("flyway.postgresql.transactional.lock" to "false"))

fun recoveryFor(error: FlywayException, sessionTablesExist: () -> Boolean): IllegalStateException? =
    if (error.message.orEmpty().contains(NO_HISTORY_TABLE) && sessionTablesExist()) {
        IllegalStateException(RECOVERY, error)
    } else {
        null
    }

fun failedBuildRecoveryFor(error: FlywayException): IllegalStateException? =
    if (error.message.orEmpty().contains(SESSION_INDEX_FAILURE)) {
        IllegalStateException(FAILED_BUILD_RECOVERY, error)
    } else {
        null
    }

fun invalidIndexRecovery(invalidIndexes: () -> List<String>): IllegalStateException? =
    if (invalidIndexes().isNotEmpty()) IllegalStateException(FAILED_BUILD_RECOVERY) else null

fun migrate(settings: MigrationSettings) {
    invalidIndexRecovery { settings.invalidSessionIndexes() }?.let { throw it }
    try {
        flywayConfiguration(settings).load().migrate()
    } catch (error: FlywayException) {
        throw recoveryFor(error) { settings.sessionTablesExist() }
            ?: failedBuildRecoveryFor(error)
            ?: error
    }
}

private fun MigrationSettings.sessionTablesExist(): Boolean =
    dataSource().connection.use { connection ->
        connection.createStatement().use { statement ->
            statement.executeQuery(SESSION_TABLES_SQL).use {
                it.next()
                it.getInt(1) > 0
            }
        }
    }

internal fun MigrationSettings.invalidSessionIndexes(): List<String> =
    dataSource().connection.use { connection ->
        connection.createStatement().use { statement ->
            statement.executeQuery(INVALID_SESSION_INDEXES_SQL).use { rows ->
                generateSequence { if (rows.next()) rows.getString(1) else null }.toList()
            }
        }
    }

fun main() {
    migrate(MigrationSettings.from(System::getenv))
}
