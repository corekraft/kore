package dev.kore.grants.persistence

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class MigrateConfigTest {
    private val password = listOf("pass", "word", "test").joinToString("-")

    private val env =
        mapOf(
            "PGHOST" to "db.internal",
            "PGPORT" to "5432",
            "PGDATABASE" to "grants",
            "PGUSER" to "migrator",
            "PGPASSWORD" to password,
        )

    @Test
    fun `the migrate command pools two connections named grants-migrate at the URL built from the environment`() {
        val config = migrateConfig(env)

        val expectedUrl = "jdbc:postgresql://${env.getValue("PGHOST")}:${env.getValue("PGPORT")}/${env.getValue("PGDATABASE")}"

        assertEquals(expectedUrl, config.jdbcUrl)
        assertEquals(2, config.maximumPoolSize)
        assertEquals("grants-migrate", config.poolName)
    }

    @Test
    fun `the migrate command requires TLS on every connection by default through the sslmode driver property`() {
        val config = migrateConfig(env)

        assertEquals("require", config.dataSourceProperties.getProperty("sslmode"))
    }

    @Test
    fun `the migrate command connects with the sslmode that its caller passes in place of the default`() {
        val config = migrateConfig(env, "disable")

        assertEquals("disable", config.dataSourceProperties.getProperty("sslmode"))
    }

    @Test
    fun `the migrate command migrates a database through the pool it builds from the environment`() {
        val database = TestDatabase.dataSource()
        val databaseEnv =
            mapOf(
                "PGHOST" to present(database.serverName, "host"),
                "PGPORT" to database.portNumber.toString(),
                "PGDATABASE" to present(database.databaseName, "database name"),
                "PGUSER" to present(database.user, "user name"),
                "PGPASSWORD" to present(database.password, "password"),
            )

        val pool = migrateDataSource(databaseEnv, "disable")
        try {
            migrate(pool)

            val tableExists =
                TestDatabase.jdbi().withHandle<Boolean, Exception> { handle ->
                    handle
                        .createQuery("select to_regclass('schema_migrations') is not null")
                        .mapTo(Boolean::class.java)
                        .one()
                }
            assertTrue(tableExists)
        } finally {
            pool.close()
        }
    }

    @Test
    fun `the migrate command refuses to start with a missing variable and names it with the fix`() {
        val error =
            assertThrows(IllegalStateException::class.java) {
                migrateConfig(env - "PGHOST")
            }

        assertTrue(error.message!!.startsWith("PGHOST is not set."), error.message)
        assertTrue(error.message!!.contains("Set PGHOST in the environment"), error.message)
    }

    private fun present(value: String?, what: String): String =
        requireNotNull(value) {
            "The Testcontainers PostgreSQL gives no $what. Check the container that TestDatabase starts, then rerun the migrate test."
        }
}
