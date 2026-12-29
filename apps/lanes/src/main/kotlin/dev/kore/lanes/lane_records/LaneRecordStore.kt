package dev.kore.lanes.lane_records

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.sql.Connection
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import org.springframework.jdbc.core.ConnectionCallback
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

sealed class LaneRecordOutcome {
    data class Updated(val record: LaneRecord?) : LaneRecordOutcome()

    data class Repeated(val record: LaneRecord?) : LaneRecordOutcome()

    data class StaleVersion(val current: Long) : LaneRecordOutcome()

    object KeyReused : LaneRecordOutcome()
}

class LaneRecordStore(private val jdbc: JdbcTemplate, private val flags: FlagSource) {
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
        return jdbc.execute(
            ConnectionCallback<LaneRecordOutcome> { connection ->
                connection.autoCommit = false
                try {
                    val outcome = updateInTransaction(connection, product, brief, state, version, key)
                    if (outcome is LaneRecordOutcome.Updated || outcome is LaneRecordOutcome.Repeated) {
                        connection.commit()
                    } else {
                        connection.rollback()
                    }
                    outcome
                } catch (failure: Throwable) {
                    connection.rollback()
                    throw failure
                } finally {
                    connection.autoCommit = true
                }
            }
        ) ?: throw IllegalStateException("The database returned no outcome for the lane record update.")
    }

    private fun updateInTransaction(
        connection: Connection,
        product: String,
        brief: String?,
        state: String?,
        version: Long,
        key: String,
    ): LaneRecordOutcome {
        storedRequest(connection, key)?.let { stored ->
            val sameCall = stored.product == product && stored.brief == brief && stored.state == state &&
                stored.version == version
            return if (sameCall) LaneRecordOutcome.Repeated(stored.record) else LaneRecordOutcome.KeyReused
        }
        if (brief == null && state == null) {
            val current = currentVersion(connection, product)
            if (version != current) return LaneRecordOutcome.StaleVersion(current)
            val record = read(connection, product)
            insertRequest(connection, key, product, brief, state, version, record)
            return LaneRecordOutcome.Updated(record)
        }
        val updated = upsert(connection, product, brief, state, version)
        if (updated == null) return LaneRecordOutcome.StaleVersion(currentVersion(connection, product))
        insertRequest(connection, key, product, brief, state, version, updated)
        return LaneRecordOutcome.Updated(updated)
    }

    private fun storedRequest(connection: Connection, key: String): StoredUpdate? =
        connection.prepareStatement(SELECT_REQUEST_SQL).use { statement ->
            statement.setString(1, key)
            statement.executeQuery().use { rs ->
                if (!rs.next()) {
                    null
                } else {
                    StoredUpdate(
                        product = rs.getString("product"),
                        brief = rs.getString("brief"),
                        state = rs.getString("state"),
                        version = rs.getLong("version"),
                        record = LaneRecord(
                            product = rs.getString("product"),
                            brief = rs.getString("result_brief"),
                            state = rs.getString("result_state"),
                            recordedAt = rs.getTimestamp("result_recorded_at").toInstant(),
                            version = rs.getLong("result_version"),
                        ),
                    )
                }
            }
        }

    private fun upsert(connection: Connection, product: String, brief: String?, state: String?, version: Long): LaneRecord? =
        connection.prepareStatement(UPSERT_SQL).use { statement ->
            statement.setString(1, product)
            statement.setString(2, brief)
            statement.setString(3, state)
            statement.setLong(4, version)
            statement.setString(5, product)
            statement.setLong(6, version)
            statement.executeQuery().use { rs ->
                if (rs.next()) toLaneRecord(rs) else null
            }
        }

    private fun insertRequest(
        connection: Connection,
        key: String,
        product: String,
        brief: String?,
        state: String?,
        version: Long,
        result: LaneRecord?,
    ) {
        connection.prepareStatement(INSERT_REQUEST_SQL).use { statement ->
            statement.setString(1, key)
            statement.setString(2, product)
            statement.setString(3, brief)
            statement.setString(4, state)
            statement.setLong(5, version)
            statement.setString(6, result?.brief)
            statement.setString(7, result?.state)
            statement.setLong(8, result?.version ?: version)
            statement.setTimestamp(9, Timestamp.from(result?.recordedAt ?: Instant.now()))
            statement.executeUpdate()
        }
    }

    private fun read(connection: Connection, product: String): LaneRecord? =
        connection.prepareStatement(SELECT_SQL + " WHERE product = ?").use { statement ->
            statement.setString(1, product)
            statement.executeQuery().use { rs ->
                if (rs.next()) toLaneRecord(rs) else null
            }
        }

    private fun currentVersion(connection: Connection, product: String): Long =
        connection.prepareStatement(CURRENT_VERSION_SQL).use { statement ->
            statement.setString(1, product)
            statement.executeQuery().use { rs ->
                if (rs.next()) rs.getLong("version") else 0L
            }
        }

    private fun readLocked(product: String): LaneRecord? =
        jdbc.query(
            SELECT_SQL + " WHERE product = ?",
            RowMapper { rs, _ -> toLaneRecord(rs) },
            product
        ).singleOrNull()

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

    private data class StoredUpdate(
        val product: String,
        val brief: String?,
        val state: String?,
        val version: Long,
        val record: LaneRecord,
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

        const val SELECT_REQUEST_SQL =
            """
            SELECT product, brief, state, version, result_brief, result_state, result_version, result_recorded_at
            FROM lane_record_requests
            WHERE request_id = ?
            """

        const val INSERT_REQUEST_SQL =
            """
            INSERT INTO lane_record_requests (
                request_id, product, brief, state, version,
                result_brief, result_state, result_version, result_recorded_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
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
