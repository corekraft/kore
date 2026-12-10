package dev.kore.bff.migration

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.sql.DriverManager
import java.util.concurrent.Callable
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

@EnabledIfEnvironmentVariable(named = "KOTLIN_BFF_POSTGRES_TESTS", matches = "true")
class MigratePostgresTest {
    private val container: PostgreSQLContainer by lazy {
        PostgreSQLContainer(DockerImageName.parse(IMAGE).asCompatibleSubstituteFor("postgres"))
            .apply { start() }
    }

    private val counter = AtomicInteger()

    private fun emptyDatabase(): MigrationSettings {
        val name = "bff_${counter.incrementAndGet()}"
        val host = "${container.host}:${container.firstMappedPort}"
        DriverManager.getConnection(
            "jdbc:postgresql://$host/${container.databaseName}",
            container.username,
            container.password,
        ).use { connection ->
            connection.createStatement().use { it.executeUpdate("CREATE DATABASE $name") }
        }
        return MigrationSettings(
            url = "jdbc:postgresql://$host/$name",
            username = container.username,
            password = container.password,
        )
    }

    private fun MigrationSettings.count(sql: String): Int =
        DriverManager.getConnection(url, username, password()).use { connection ->
            connection.createStatement().use { statement ->
                statement.executeQuery(sql).use {
                    it.next()
                    it.getInt(1)
                }
            }
        }

    @Test
    fun `creates both session tables on an empty PostgreSQL database`() {
        val database = emptyDatabase()

        migrate(database)

        assertEquals(2, database.count(SESSION_TABLES_SQL))
    }

    @Test
    fun `a second run on a migrated database changes nothing and records one applied migration`() {
        val database = emptyDatabase()

        migrate(database)
        migrate(database)

        assertEquals(1, database.count("SELECT COUNT(*) FROM schema_migrations WHERE success"))
    }

    @Test
    fun `eight runs that start at the same moment all succeed and leave both tables`() {
        val database = emptyDatabase()
        val runs = 8
        val barrier = CyclicBarrier(runs)
        val pool = Executors.newFixedThreadPool(runs)
        try {
            val results = (1..runs).map {
                pool.submit(
                    Callable {
                        barrier.await()
                        migrate(database)
                    },
                )
            }
            results.forEach { it.get() }
        } finally {
            pool.shutdownNow()
        }

        assertEquals(2, database.count(SESSION_TABLES_SQL))
        assertEquals(1, database.count("SELECT COUNT(*) FROM schema_migrations WHERE success"))
    }

    private companion object {
        const val SESSION_TABLES_SQL =
            "SELECT COUNT(*) FROM information_schema.tables " +
                "WHERE table_name IN ('spring_session', 'spring_session_attributes')"

        const val IMAGE =
            "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9"
    }
}
