package dev.kore.lanes.weights

import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class PostgresWeightStore(private val jdbc: JdbcTemplate) : WeightStore {
    override fun append(entry: WeightEntry) {
        jdbc.update(
            "INSERT INTO weight_entries (product, weight, reason, entry_key, version, changed, caller) VALUES (?, ?, ?, ?, ?, ?, ?)",
            entry.product,
            entry.weight,
            entry.reason,
            entry.key,
            entry.version,
            entry.changed,
            entry.caller,
        )
    }

    override fun entries(): List<WeightEntry> =
        jdbc.query(
            "SELECT product, weight, reason, entry_key, version, changed, caller FROM weight_entries ORDER BY row_id",
            RowMapper { rs, _ ->
                WeightEntry(
                    product = rs.getString("product"),
                    weight = rs.getLong("weight"),
                    reason = rs.getString("reason"),
                    key = rs.getString("entry_key"),
                    version = rs.getLong("version").takeUnless { rs.wasNull() },
                    changed = rs.getBoolean("changed"),
                    caller = rs.getString("caller"),
                )
            },
        )
}
