package dev.kore.lanes.audit

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class AuditStoreSelectionTest {
    @Test
    fun `keeps the audit entries in memory when no database is set`() {
        assertThat(auditStoreOf(null)).isInstanceOf(InMemoryAuditStore::class.java)
    }

    @Test
    fun `keeps the audit entries in the database when a database is set`() {
        assertThat(auditStoreOf(ClaimsDatabase.migratedJdbc())).isInstanceOf(PostgresAuditStore::class.java)
    }
}
