package dev.kore.bff.migration

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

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
    fun `builds the PostgreSQL URL and the user from the PG variables`() {
        val settings = from(complete)
        assertEquals("jdbc:postgresql://db.example:5432/bff?sslmode=require", settings.url)
        assertEquals("owner", settings.username)
        assertEquals("test-only-password-value", settings.password())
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
    fun `printing the settings never shows the password`() {
        val printed = from(complete).toString()
        assertFalse(printed.contains("test-only-password-value"), printed)
    }
}
