package dev.kore.lanes.audit

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoMoreInteractions

class AuditLogTest {
    private val now = Instant.parse("2026-12-23T12:00:00Z")
    private val store = mock(AuditStore::class.java)
    private val audit = AuditLog(store, Clock.fixed(now, ZoneOffset.UTC))

    @Test
    fun `appends one entry with the caller, the subject, the time, the value before, the value after, the reason and the key`() {
        audit.audit(
            caller = "set-weight",
            subject = "weight/alpha",
            before = "0",
            after = "3",
            reason = "owner sets alpha",
            key = "key-1",
        )

        verify(store).append(
            AuditEntry(
                caller = "set-weight",
                subject = "weight/alpha",
                at = now,
                before = "0",
                after = "3",
                reason = "owner sets alpha",
                key = "key-1",
            ),
        )
    }

    @Test
    fun `keeps one entry for a key and a subject, so the same call audited again after a failed write leaves one entry`() {
        given(store.entries()).willReturn(listOf(entryFor(subject = "weight/alpha", key = "key-1")))

        audit.audit(
            caller = "set-weight",
            subject = "weight/alpha",
            before = "0",
            after = "3",
            reason = "owner sets alpha",
            key = "key-1",
        )

        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `appends an entry for a key that an entry of another subject already holds`() {
        given(store.entries()).willReturn(listOf(entryFor(subject = "weight/beta", key = "key-1")))

        audit.audit(
            caller = "set-weight",
            subject = "weight/alpha",
            before = "0",
            after = "3",
            reason = "owner sets alpha",
            key = "key-1",
        )

        verify(store).append(entryFor(subject = "weight/alpha", key = "key-1"))
    }

    @Test
    fun `appends an entry when the key and subject match but the before or after differ`() {
        given(store.entries()).willReturn(listOf(entryFor(subject = "weight/alpha", key = "key-1", before = "0", after = "3")))

        audit.audit(
            caller = "set-weight",
            subject = "weight/alpha",
            before = "3",
            after = "5",
            reason = "owner sets alpha",
            key = "key-1",
        )

        verify(store).append(AuditEntry(
            caller = "set-weight",
            subject = "weight/alpha",
            at = now,
            before = "3",
            after = "5",
            reason = "owner sets alpha",
            key = "key-1",
        ))
    }

    @Test
    fun `appends an entry when all fields match except the caller, so two callers each have an entry`() {
        given(store.entries()).willReturn(listOf(AuditEntry(
            caller = "caller-1",
            subject = "weight/alpha",
            at = now,
            before = "0",
            after = "3",
            reason = "owner sets alpha",
            key = "key-1",
        )))

        audit.audit(
            caller = "caller-2",
            subject = "weight/alpha",
            before = "0",
            after = "3",
            reason = "owner sets alpha",
            key = "key-1",
        )

        verify(store).append(AuditEntry(
            caller = "caller-2",
            subject = "weight/alpha",
            at = now,
            before = "0",
            after = "3",
            reason = "owner sets alpha",
            key = "key-1",
        ))
    }


    private fun entryFor(subject: String, key: String, before: String = "0", after: String = "3"): AuditEntry = AuditEntry(
        caller = "set-weight",
        subject = subject,
        at = now,
        before = before,
        after = after,
        reason = "owner sets alpha",
        key = key,
    )

    private fun anyEntry(): AuditEntry = any(AuditEntry::class.java) ?: entryFor(subject = "", key = "")
}
