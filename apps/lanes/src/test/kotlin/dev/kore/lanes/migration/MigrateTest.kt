package dev.kore.lanes.migration

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class MigrationSettingsTest {
    @Test
    fun `missing PGHOST gives actionable error message`() {
        val errorMessage = try {
            MigrationSettings.from { variable ->
                when (variable) {
                    "PGHOST" -> null
                    else -> "value"
                }
            }
            null
        } catch (e: IllegalStateException) {
            e.message
        }

        assertThat(errorMessage).contains("PGHOST")
        assertThat(errorMessage).contains("PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and PGSSLMODE")
    }

    @Test
    fun `missing PGPORT gives actionable error message`() {
        val errorMessage = try {
            MigrationSettings.from { variable ->
                when (variable) {
                    "PGPORT" -> null
                    else -> "value"
                }
            }
            null
        } catch (e: IllegalStateException) {
            e.message
        }

        assertThat(errorMessage).contains("PGPORT")
        assertThat(errorMessage).contains("PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and PGSSLMODE")
    }

    @Test
    fun `missing PGDATABASE gives actionable error message`() {
        val errorMessage = try {
            MigrationSettings.from { variable ->
                when (variable) {
                    "PGDATABASE" -> null
                    else -> "value"
                }
            }
            null
        } catch (e: IllegalStateException) {
            e.message
        }

        assertThat(errorMessage).contains("PGDATABASE")
        assertThat(errorMessage).contains("PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and PGSSLMODE")
    }

    @Test
    fun `missing PGUSER gives actionable error message`() {
        val errorMessage = try {
            MigrationSettings.from { variable ->
                when (variable) {
                    "PGUSER" -> null
                    else -> "value"
                }
            }
            null
        } catch (e: IllegalStateException) {
            e.message
        }

        assertThat(errorMessage).contains("PGUSER")
        assertThat(errorMessage).contains("PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and PGSSLMODE")
    }

    @Test
    fun `missing PGPASSWORD gives actionable error message`() {
        val errorMessage = try {
            MigrationSettings.from { variable ->
                when (variable) {
                    "PGPASSWORD" -> null
                    else -> "value"
                }
            }
            null
        } catch (e: IllegalStateException) {
            e.message
        }

        assertThat(errorMessage).contains("PGPASSWORD")
        assertThat(errorMessage).contains("PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and PGSSLMODE")
    }

    @Test
    fun `missing PGSSLMODE gives actionable error message`() {
        val errorMessage = try {
            MigrationSettings.from { variable ->
                when (variable) {
                    "PGSSLMODE" -> null
                    else -> "value"
                }
            }
            null
        } catch (e: IllegalStateException) {
            e.message
        }

        assertThat(errorMessage).contains("PGSSLMODE")
        assertThat(errorMessage).contains("PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and PGSSLMODE")
    }
}
