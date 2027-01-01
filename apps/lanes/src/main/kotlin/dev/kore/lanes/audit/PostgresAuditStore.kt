package dev.kore.lanes.audit

import java.sql.Timestamp
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class PostgresAuditStore(private val jdbc: JdbcTemplate) : AuditStore {
    override fun append(entry: AuditEntry) {
        jdbc.update(
            "INSERT INTO audit_entries (caller, subject, recorded_at, before_value, after_value, reason, entry_key) VALUES (?, ?, ?, ?, ?, ?, ?)",
            entry.caller,
            entry.subject,
            Timestamp.from(entry.at),
            entry.before,
            entry.after,
            entry.reason,
            entry.key,
        )
    }

    override fun entries(): List<AuditEntry> =
        jdbc.query(
            "SELECT caller, subject, recorded_at, before_value, after_value, reason, entry_key FROM audit_entries ORDER BY row_id",
            RowMapper { rs, _ ->
                AuditEntry(
                    caller = rs.getString("caller"),
                    subject = rs.getString("subject"),
                    at = rs.getTimestamp("recorded_at").toInstant(),
                    before = rs.getString("before_value"),
                    after = rs.getString("after_value"),
                    reason = rs.getString("reason"),
                    key = rs.getString("entry_key"),
                )
            },
        )
}
