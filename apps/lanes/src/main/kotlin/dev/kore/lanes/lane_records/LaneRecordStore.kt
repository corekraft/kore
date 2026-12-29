package dev.kore.lanes.lane_records

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.sql.ResultSet
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

sealed class LaneRecordOutcome {
    data class Updated(val record: LaneRecord?) : LaneRecordOutcome()

    data class Repeated(val record: LaneRecord?) : LaneRecordOutcome()

    data class StaleVersion(val current: Long) : LaneRecordOutcome()

    object KeyReused : LaneRecordOutcome()
}

class LaneRecordStore(private val jdbc: JdbcTemplate, private val flags: FlagSource) {
    private val completedKeys = mutableMapOf<String, CompletedUpdate>()

    @Synchronized
    fun read(product: String): LaneRecord? {
        requireFlagOn()
        return readLocked(product)
    }

    fun setBrief(product: String, brief: String, version: Long, key: String): LaneRecordOutcome =
        update(product, brief, null, version, key)

    fun setState(product: String, state: String, version: Long, key: String): LaneRecordOutcome =
        update(product, null, state, version, key)

    @Synchronized
    fun update(product: String, brief: String?, state: String?, version: Long, key: String): LaneRecordOutcome {
        requireFlagOn()
        brief?.let {
            require(it.toByteArray(Charsets.UTF_8).size <= MAX_SIZE) {
                "The brief is longer than $MAX_SIZE bytes. Send a shorter brief."
            }
        }
        state?.let {
            require(it.toByteArray(Charsets.UTF_8).size <= MAX_SIZE) {
                "The state is longer than $MAX_SIZE bytes. Send a shorter state."
            }
        }
        completedKeys[key]?.let { stored ->
            val sameCall = stored.product == product && stored.brief == brief && stored.state == state &&
                stored.version == version
            return if (sameCall) LaneRecordOutcome.Repeated(stored.record) else LaneRecordOutcome.KeyReused
        }
        if (brief == null && state == null) {
            val current = currentVersion(product)
            if (version != current) return LaneRecordOutcome.StaleVersion(current)
            val record = readLocked(product)
            completedKeys[key] = CompletedUpdate(product, brief, state, version, record)
            return LaneRecordOutcome.Updated(record)
        }
        val updated = jdbc.query(
            UPSERT_SQL,
            RowMapper { rs, _ -> toLaneRecord(rs) },
            product,
            brief,
            state,
            version,
            product,
            version,
        ).singleOrNull()
        if (updated == null) return LaneRecordOutcome.StaleVersion(currentVersion(product))
        completedKeys[key] = CompletedUpdate(product, brief, state, version, updated)
        return LaneRecordOutcome.Updated(updated)
    }

    private fun readLocked(product: String): LaneRecord? =
        jdbc.query(
            SELECT_SQL + " WHERE product = ?",
            RowMapper { rs, _ -> toLaneRecord(rs) },
            product
        ).singleOrNull()

    private fun currentVersion(product: String): Long =
        jdbc.query(
            CURRENT_VERSION_SQL,
            RowMapper { rs, _ -> rs.getLong("version") },
            product
        ).singleOrNull() ?: 0L

    private fun requireFlagOn() {
        if (!isOn(LANE_RECORDS_FLAG, flags)) throw LaneRecordsFlagOff()
    }

    private fun toLaneRecord(rs: ResultSet): LaneRecord =
        LaneRecord(
            product = rs.getString("product"),
            brief = rs.getString("brief"),
            state = rs.getString("state"),
            recordedAt = rs.getTimestamp("recorded_at").toInstant(),
            version = rs.getLong("version"),
        )

    private data class CompletedUpdate(
        val product: String,
        val brief: String?,
        val state: String?,
        val version: Long,
        val record: LaneRecord?,
    )

    private companion object {
        const val LANE_RECORDS_FLAG = "lanes-lane-records"
        const val MAX_SIZE = 32768

        const val SELECT_SQL =
            """
            SELECT product, brief, state, recorded_at, version
            FROM lane_records
            """

        const val CURRENT_VERSION_SQL =
            """
            SELECT version
            FROM lane_records
            WHERE product = ?
            """

        const val UPSERT_SQL =
            """
            INSERT INTO lane_records (product, brief, state, version)
            SELECT ?, ?, ?, 1
            WHERE ? = 0 OR EXISTS (SELECT 1 FROM lane_records WHERE product = ?)
            ON CONFLICT (product) DO UPDATE
            SET brief = COALESCE(EXCLUDED.brief, lane_records.brief),
                state = COALESCE(EXCLUDED.state, lane_records.state),
                recorded_at = now(),
                version = lane_records.version + 1
            WHERE lane_records.version = ?
            RETURNING product, brief, state, recorded_at, version
            """
    }
}

class LaneRecordsFlagOff : RuntimeException("The lanes-lane-records flag is off. Enable it to use lane records.")
