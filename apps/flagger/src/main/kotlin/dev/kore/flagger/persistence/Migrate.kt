package dev.kore.flagger.persistence

import org.flywaydb.core.Flyway
import org.postgresql.ds.PGSimpleDataSource
import javax.sql.DataSource

fun migrate(dataSource: DataSource) {
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration")
        .failOnMissingLocations(true)
        .table("schema_migrations")
        .load()
        .migrate()
}

fun main() {
    fun env(name: String) =
        System.getenv(name)?.takeIf { it.isNotBlank() }
            ?: error("$name is not set; the migrate command needs PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and PGSSLMODE")
    migrate(
        PGSimpleDataSource().also {
            it.setServerName(env("PGHOST"))
            it.setPortNumber(env("PGPORT").toInt())
            it.setDatabaseName(env("PGDATABASE"))
            it.setUser(env("PGUSER"))
            it.setPassword(env("PGPASSWORD"))
            it.setSslMode(env("PGSSLMODE"))
        },
    )
}
