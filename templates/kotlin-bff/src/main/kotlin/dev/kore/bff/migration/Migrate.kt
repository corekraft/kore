package dev.kore.bff.migration

import org.flywaydb.core.Flyway
import org.flywaydb.core.api.FlywayException
import org.flywaydb.core.api.configuration.FluentConfiguration

const val RECOVERY =
    "migrate refuses a database that the app already started against: its session tables exist " +
        "but schema_migrations does not. Stop the app, run " +
        "`DROP TABLE SPRING_SESSION_ATTRIBUTES, SPRING_SESSION;` on that database, then run " +
        "`gradle migrate` in templates/kotlin-bff before the app starts again. " +
        "Signed-in users sign in again."

private const val NO_HISTORY_TABLE = "no schema history table"

fun flywayConfiguration(settings: MigrationSettings): FluentConfiguration =
    Flyway.configure()
        .dataSource(settings.dataSource())
        .locations("classpath:db/migration")
        .table("schema_migrations")
        .initSql("SET lock_timeout = '5s'; SET statement_timeout = '60s'")
        .configuration(mapOf("flyway.postgresql.transactional.lock" to "false"))

fun recoveryFor(error: FlywayException): IllegalStateException? =
    if (error.message.orEmpty().contains(NO_HISTORY_TABLE)) IllegalStateException(RECOVERY, error) else null

fun migrate(settings: MigrationSettings) {
    try {
        flywayConfiguration(settings).load().migrate()
    } catch (error: FlywayException) {
        throw recoveryFor(error) ?: error
    }
}

fun main() {
    migrate(MigrationSettings.from(System::getenv))
}
