package dev.kore.lanes.audit

import dev.kore.lanes.claims.ClaimsDatabase
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class PostgresAuditStoreTest {
    private val at = Instant.parse("2026-12-30T10:15:30Z")

    @Test
    fun `keeps each audit entry with its fields after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        PostgresAuditStore(jdbc).append(entry("first"))

        assertThat(PostgresAuditStore(jdbc).entries()).containsExactly(entry("first"))
    }

    @Test
    fun `keeps the audit entries in the order they were appended`() {
        val store = PostgresAuditStore(ClaimsDatabase.migratedJdbc())
        store.append(entry("first"))
        store.append(entry("second"))

        assertThat(store.entries().map { it.reason }).containsExactly("first", "second")
    }

    @Test
    fun `keeps the subject of an audit entry as it was written`() {
        val store = PostgresAuditStore(ClaimsDatabase.migratedJdbc())
        store.append(entry("first"))

        assertThat(store.entries().single().subject).isEqualTo("weight/alpha")
    }

    private fun entry(reason: String) =
        AuditEntry(
            caller = "owner-main",
            subject = "weight/alpha",
            at = at,
            before = "3",
            after = "5",
            reason = reason,
            key = "key-$reason",
        )
}
