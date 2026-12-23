package dev.kore.lanes.claims

import java.sql.DriverManager
import java.util.concurrent.atomic.AtomicInteger
import org.flywaydb.core.Flyway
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

    fun migratedJdbc(): JdbcTemplate {
        val name = "lanes_${counter.incrementAndGet()}"
        val host = "${container.host}:${container.firstMappedPort}"
        DriverManager.getConnection("jdbc:postgresql://$host/${container.databaseName}", container.username, container.password)
            .use { connection ->
                connection.createStatement().use { it.executeUpdate("CREATE DATABASE $name") }
            }
        val url = "jdbc:postgresql://$host/$name"
        Flyway.configure()
            .dataSource(url, container.username, container.password)
            .locations("classpath:db/migration")
            .load()
            .migrate()
        return JdbcTemplate(DriverManagerDataSource(url, container.username, container.password))
    }
}
