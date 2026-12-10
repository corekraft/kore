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

fun flywayConfiguration(settings: MigrationSettings): FluentConfiguration =
    Flyway.configure()
        .dataSource(settings.dataSource())
        .locations("classpath:db/migration")
        .table("schema_migrations")
        .initSql("SET lock_timeout = '5s'; SET statement_timeout = '60s'")
        .configuration(mapOf("flyway.postgresql.transactional.lock" to "false"))

fun recoveryFor(error: FlywayException, sessionTablesExist: () -> Boolean): IllegalStateException? =
    if (error.message.orEmpty().contains(NO_HISTORY_TABLE) && sessionTablesExist()) {
        IllegalStateException(RECOVERY, error)
    } else {
        null
    }

fun migrate(settings: MigrationSettings) {
    try {
        flywayConfiguration(settings).load().migrate()
    } catch (error: FlywayException) {
        throw recoveryFor(error) { settings.sessionTablesExist() } ?: error
    }
}

private fun MigrationSettings.sessionTablesExist(): Boolean =
    dataSource().connection.use { connection ->
        connection.createStatement().use { statement ->
            statement.executeQuery(
                "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'spring_session'",
            ).use {
                it.next()
                it.getInt(1) > 0
            }
        }
    }

fun main() {
    migrate(MigrationSettings.from(System::getenv))
}
