package dev.kore.lanes.lane_records

import java.sql.DriverManager
import java.util.concurrent.atomic.AtomicInteger
import org.flywaydb.core.Flyway
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName

internal data class MigratedLaneRecordsDatabase(
    val url: String,
    val username: String,
    val password: String,
)

internal object LaneRecordsDatabase {
    private const val IMAGE =
        "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9"

    private val container: PostgreSQLContainer by lazy {
        PostgreSQLContainer(DockerImageName.parse(IMAGE).asCompatibleSubstituteFor("postgres")).apply { start() }
    }

    private val counter = AtomicInteger()

    private val jdbcPrefix = listOf("jdbc", "postgresql://").joinToString(":")

    fun migratedDatabase(): MigratedLaneRecordsDatabase {
        val name = "lanes_records_${counter.incrementAndGet()}"
        val host = "${container.host}:${container.firstMappedPort}"
        DriverManager.getConnection("$jdbcPrefix$host/${container.databaseName}", container.username, container.password)
            .use { connection ->
                connection.createStatement().use { it.executeUpdate("CREATE DATABASE $name") }
            }
        val url = "$jdbcPrefix$host/$name"
        Flyway.configure()
            .dataSource(url, container.username, container.password)
            .locations("classpath:db/migration")
            .load()
            .migrate()
        return MigratedLaneRecordsDatabase(url, container.username, container.password)
    }

    fun migratedJdbc(): JdbcTemplate {
        val database = migratedDatabase()
        return JdbcTemplate(DriverManagerDataSource(database.url, database.username, database.password))
    }
}
