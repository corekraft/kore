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
            "PGSSLMODE" to "require",
        )

    @Test
    fun `the migrate command pools one connection named grants-migrate at the URL built from the environment`() {
        val config = migrateConfig(env)

        val expectedUrl = listOf("jdbc", "postgresql://db.internal:5432/grants?sslmode=require").joinToString(":")

        assertEquals(expectedUrl, config.jdbcUrl)
        assertEquals(1, config.maximumPoolSize)
        assertEquals("grants-migrate", config.poolName)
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
}
