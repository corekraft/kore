package dev.kore.bff.migration

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.postgresql.ds.PGSimpleDataSource

class MigrationSettingsTest {
    private val complete = mapOf(
        "PGHOST" to "db.example",
        "PGPORT" to "5432",
        "PGDATABASE" to "bff",
        "PGUSER" to "owner",
        "PGPASSWORD" to "test-only-password-value",
        "PGSSLMODE" to "require",
    )

    private fun from(variables: Map<String, String>) = MigrationSettings.from { variables[it] }

    @Test
    fun `builds a PostgreSQL data source from the PG variables`() {
        val dataSource = from(complete).dataSource() as PGSimpleDataSource
        assertEquals("db.example", dataSource.serverName)
        assertEquals(5432, dataSource.portNumber)
        assertEquals("bff", dataSource.databaseName)
        assertEquals("owner", dataSource.user)
        assertEquals("test-only-password-value", dataSource.password)
        assertEquals("require", dataSource.sslMode)
    }

    @Test
    fun `a missing or blank variable stops the migrate command, and the message names that variable`() {
        for (variable in listOf("PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD", "PGSSLMODE")) {
            for (value in listOf(null, " ")) {
                val variables = complete.toMutableMap().also {
                    if (value == null) it.remove(variable) else it[variable] = value
                }
                val error = assertThrows(IllegalStateException::class.java) { from(variables) }
                assertTrue(error.message!!.startsWith("$variable is not set;"), error.message)
            }
        }
    }

    @Test
    fun `a PGPORT that is not a whole number stops the migrate command, and the message names PGPORT`() {
        val error = assertThrows(IllegalStateException::class.java) {
            from(complete + ("PGPORT" to "five"))
        }
        assertTrue(error.message!!.startsWith("PGPORT must be a whole number"), error.message)
    }

    @Test
    fun `printing the settings never shows the password`() {
        val printed = from(complete).toString()
        assertFalse(printed.contains("test-only-password-value"), printed)
    }
}
