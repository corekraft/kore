package dev.kore.grants.audit

fun interface AuditLog {
    fun record(line: String)

    companion object {
        val DISCARD: AuditLog = AuditLog { }
    }
}
