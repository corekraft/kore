package dev.kore.lanes.audit

import java.time.Clock
import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList

data class AuditEntry(
    val caller: String,
    val subject: String,
    val at: Instant,
    val before: String,
    val after: String,
    val reason: String,
)

interface AuditStore {
    fun append(entry: AuditEntry)

    fun entries(): List<AuditEntry>
}

class InMemoryAuditStore : AuditStore {
    private val log = CopyOnWriteArrayList<AuditEntry>()

    override fun append(entry: AuditEntry) {
        log.add(entry)
    }

    override fun entries(): List<AuditEntry> = log.toList()
}

class AuditLog(private val store: AuditStore, private val clock: Clock) {
    fun audit(caller: String, subject: String, before: String, after: String, reason: String) {
        store.append(
            AuditEntry(caller = caller, subject = subject, at = clock.instant(), before = before, after = after, reason = reason),
        )
    }
}
