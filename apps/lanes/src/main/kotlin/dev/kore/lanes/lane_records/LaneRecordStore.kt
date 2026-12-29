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
    private val versions = mutableMapOf<String, Long>()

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
            return if (sameCall) LaneRecordOutcome.Repeated(readLocked(product)) else LaneRecordOutcome.KeyReused
        }
        val current = versions[product] ?: 0L
        if (version != current) return LaneRecordOutcome.StaleVersion(current)
        if (brief != null || state != null) {
            jdbc.update(UPSERT_SQL, product, brief, state)
            versions[product] = current + 1
        }
        val record = readLocked(product)
        completedKeys[key] = CompletedUpdate(product, brief, state, version)
        return LaneRecordOutcome.Updated(record)
    }

    private fun readLocked(product: String): LaneRecord? =
        jdbc.query(
            SELECT_SQL + " WHERE product = ?",
            RowMapper { rs, _ -> toLaneRecord(rs) },
            product
        ).singleOrNull()?.copy(version = versions[product] ?: 0L)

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

    private data class CompletedUpdate(
        val product: String,
        val brief: String?,
        val state: String?,
        val version: Long,
    )

    private companion object {
        const val LANE_RECORDS_FLAG = "lanes-lane-records"
        const val MAX_SIZE = 32768

        const val SELECT_SQL =
            """
            SELECT product, brief, state, recorded_at
            FROM lane_records
            """

        const val UPSERT_SQL =
            """
            INSERT INTO lane_records (product, brief, state)
            VALUES (?, ?, ?)
            ON CONFLICT (product) DO UPDATE
            SET brief = COALESCE(EXCLUDED.brief, lane_records.brief),
                state = COALESCE(EXCLUDED.state, lane_records.state),
                recorded_at = now()
            """
    }
}

class LaneRecordsFlagOff : RuntimeException("The lanes-lane-records flag is off. Enable it to use lane records.")
