package dev.kore.lanes.lane_records

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.sql.ResultSet
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class LaneRecordStore(private val jdbc: JdbcTemplate, private val flags: FlagSource) {
    fun read(product: String): LaneRecord? {
        requireFlagOn()
        return jdbc.query(
            SELECT_SQL + " WHERE product = ?",
            RowMapper { rs, _ -> toLaneRecord(rs) },
            product
        ).singleOrNull()
    }

    fun setBrief(product: String, brief: String) {
        requireFlagOn()
        require(brief.toByteArray(Charsets.UTF_8).size <= MAX_SIZE) {
            "The brief is longer than $MAX_SIZE bytes. Send a shorter brief."
        }
        val existing = read(product)
        if (existing == null) {
            jdbc.update(
                "INSERT INTO lane_records (product, brief) VALUES (?, ?)",
                product,
                brief
            )
        } else {
            jdbc.update(
                "UPDATE lane_records SET brief = ? WHERE product = ?",
                brief,
                product
            )
        }
    }

    fun setState(product: String, state: String) {
        requireFlagOn()
        require(state.toByteArray(Charsets.UTF_8).size <= MAX_SIZE) {
            "The state is longer than $MAX_SIZE bytes. Send a shorter state."
        }
        val existing = read(product)
        if (existing == null) {
            jdbc.update(
                "INSERT INTO lane_records (product, state) VALUES (?, ?)",
                product,
                state
            )
        } else {
            jdbc.update(
                "UPDATE lane_records SET state = ? WHERE product = ?",
                state,
                product
            )
        }
    }

    private fun requireFlagOn() {
        if (!isOn(LANE_RECORDS_FLAG, flags)) throw LaneRecordsFlagOff()
    }

    private fun toLaneRecord(rs: ResultSet): LaneRecord =
        LaneRecord(
            product = rs.getString("product"),
            brief = rs.getString("brief"),
            state = rs.getString("state"),
            recordedAt = rs.getTimestamp("recorded_at").toInstant(),
        )

    private companion object {
        const val LANE_RECORDS_FLAG = "lanes-lane-records"
        const val MAX_SIZE = 32768

        const val SELECT_SQL =
            """
            SELECT product, brief, state, recorded_at
            FROM lane_records
            """
    }
}

class LaneRecordsFlagOff : RuntimeException("The lanes-lane-records flag is off. Enable it to use lane records.")
