package dev.kore.bff.migration

import org.flywaydb.core.Flyway
import org.flywaydb.core.api.configuration.FluentConfiguration
import kotlin.system.exitProcess

fun flywayConfiguration(settings: MigrationSettings): FluentConfiguration =
    Flyway.configure()
        .dataSource(settings.url, settings.username, settings.password())
        .locations("classpath:db/migration")
        .table("schema_migrations")
        .initSql("SET lock_timeout = '5s'; SET statement_timeout = '60s'")
        .configuration(mapOf("flyway.postgresql.transactional.lock" to "false"))

fun migrate(settings: MigrationSettings) {
    flywayConfiguration(settings).load().migrate()
}

fun main() {
    val settings =
        try {
            MigrationSettings.from(System::getenv)
        } catch (failure: IllegalStateException) {
            System.err.println(failure.message)
            exitProcess(1)
        }
    migrate(settings)
}
