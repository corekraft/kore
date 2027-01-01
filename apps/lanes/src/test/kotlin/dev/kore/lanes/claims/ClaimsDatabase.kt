package dev.kore.lanes.claims

import java.sql.DriverManager
import java.util.concurrent.atomic.AtomicInteger
import org.flywaydb.core.Flyway
import org.flywaydb.core.api.MigrationVersion
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName

internal object ClaimsDatabase {
    private const val IMAGE =
        "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9"

    private val container: PostgreSQLContainer by lazy {
        PostgreSQLContainer(DockerImageName.parse(IMAGE).asCompatibleSubstituteFor("postgres")).apply { start() }
    }

    private val counter = AtomicInteger()

    private val jdbcPrefix = listOf("jdbc", "postgresql://").joinToString(":")

    fun migratedJdbc(): JdbcTemplate {
        val url = newDatabaseUrl()
        flyway(url).migrate()
        return jdbcOn(url)
    }

    fun newDatabaseUrl(): String {
        val name = "lanes_${counter.incrementAndGet()}"
        val host = "${container.host}:${container.firstMappedPort}"
        DriverManager.getConnection("$jdbcPrefix$host/${container.databaseName}", container.username, container.password)
            .use { connection ->
                connection.createStatement().use { it.executeUpdate("CREATE DATABASE $name") }
            }
        return "$jdbcPrefix$host/$name"
    }

    fun flyway(url: String, target: MigrationVersion? = null): Flyway {
        val configuration =
            Flyway.configure()
                .dataSource(url, container.username, container.password)
                .locations("classpath:db/migration")
        if (target != null) configuration.target(target)
        return configuration.load()
    }

    fun jdbcOn(url: String): JdbcTemplate = JdbcTemplate(DriverManagerDataSource(url, container.username, container.password))
}
