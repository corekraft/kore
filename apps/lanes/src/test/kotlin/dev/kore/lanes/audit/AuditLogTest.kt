package dev.kore.lanes.audit

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify

class AuditLogTest {
    private val now = Instant.parse("2026-12-23T12:00:00Z")
    private val store = mock(AuditStore::class.java)
    private val audit = AuditLog(store, Clock.fixed(now, ZoneOffset.UTC))

    @Test
    fun `appends one entry with the caller, the time, the value before, the value after and the reason`() {
        audit.audit(caller = "set-weight", before = "0", after = "3", reason = "owner sets alpha")

        verify(store).append(
            AuditEntry(caller = "set-weight", at = now, before = "0", after = "3", reason = "owner sets alpha"),
        )
    }
}
