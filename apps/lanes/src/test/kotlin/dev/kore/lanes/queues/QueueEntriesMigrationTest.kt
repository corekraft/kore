package dev.kore.lanes.queues

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.flywaydb.core.api.MigrationVersion
import org.junit.jupiter.api.Test

class QueueEntriesMigrationTest {
    @Test
    fun `stops with a message that names the product and the version, and deletes no row, when two changed rows share them`() {
        val url = ClaimsDatabase.newDatabaseUrl()
        ClaimsDatabase.flyway(url, target = MigrationVersion.fromVersion("8607")).migrate()
        val jdbc = ClaimsDatabase.jdbcOn(url)
        jdbc.update(
            "INSERT INTO queue_entries (product, leaves, reason, entry_key, version, changed) VALUES (?, ?, ?, ?, ?, ?)",
            "alpha", "11", "first", "key-1", 0L, true,
        )
        jdbc.update(
            "INSERT INTO queue_entries (product, leaves, reason, entry_key, version, changed) VALUES (?, ?, ?, ?, ?, ?)",
            "alpha", "12", "second", "key-2", 0L, true,
        )

        assertThatThrownBy { ClaimsDatabase.flyway(url).migrate() }
            .hasMessageContaining("two changed rows for product alpha at version 0")

        assertThat(JdbcQueueStore(jdbc).entries()).hasSize(2)
    }
}
