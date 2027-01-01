package dev.kore.lanes.weights

import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class PostgresSlotStore(private val jdbc: JdbcTemplate) : SlotStore {
    override fun append(entry: SlotEntry) {
        jdbc.update(
            "INSERT INTO slot_entries (total, reason, entry_key, version, changed, caller) VALUES (?, ?, ?, ?, ?, ?)",
            entry.total,
            entry.reason,
            entry.key,
            entry.version,
            entry.changed,
            entry.caller,
        )
    }

    override fun entries(): List<SlotEntry> =
        jdbc.query(
            "SELECT total, reason, entry_key, version, changed, caller FROM slot_entries ORDER BY row_id",
            RowMapper { rs, _ ->
                SlotEntry(
                    total = rs.getLong("total"),
                    reason = rs.getString("reason"),
                    key = rs.getString("entry_key"),
                    version = rs.getLong("version").takeUnless { rs.wasNull() },
                    changed = rs.getBoolean("changed"),
                    caller = rs.getString("caller"),
                )
            },
        )
}
