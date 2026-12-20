package dev.kore.grants.persistence

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import org.flywaydb.core.Flyway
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

fun migrateConfig(env: Map<String, String>): HikariConfig =
    HikariConfig().apply {
        poolName = "grants-migrate"
        maximumPoolSize = 2
        jdbcUrl =
            "jdbc:postgresql://${required(env, "PGHOST")}:${required(env, "PGPORT")}" +
                "/${required(env, "PGDATABASE")}?sslmode=${required(env, "PGSSLMODE")}"
        username = required(env, "PGUSER")
        password = required(env, "PGPASSWORD")
    }

private fun required(env: Map<String, String>, name: String): String =
    env[name]?.takeIf { it.isNotBlank() }
        ?: error(
            "$name is not set. Set $name in the environment of the migrate command, " +
                "which needs PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and PGSSLMODE.",
        )

fun migrateDataSource(env: Map<String, String>): HikariDataSource = HikariDataSource(migrateConfig(env))

fun main() {
    val dataSource = migrateDataSource(System.getenv())
    try {
        migrate(dataSource)
    } finally {
        dataSource.close()
    }
}
