package dev.kore.lanes.admission

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.sql.ResultSet
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

data class StoredAdmission(
    val sandboxId: String,
    val latestAttempt: Int,
    val refusedAttempt: Int?,
    val product: String,
    val cpuMillis: Int,
    val memoryMiB: Int,
    val lane: String,
    val services: List<String>,
    val state: String,
    val queueOrder: Int,
)

class AdmissionStore(private val jdbc: JdbcTemplate, private val flags: FlagSource) {
    fun upsert(
        sandboxId: String,
        latestAttempt: Int,
        refusedAttempt: Int?,
        product: String,
        cpuMillis: Int,
        memoryMiB: Int,
        lane: String,
        services: List<String>,
        state: String,
        queueOrder: Int,
    ) {
        if (!isOn(ADMISSIONS_FLAG, flags)) return
        val servicesArray = services.toTypedArray()
        jdbc.update(
            UPSERT_SQL,
            sandboxId,
            latestAttempt,
            refusedAttempt,
            product,
            cpuMillis,
            memoryMiB,
            lane,
            servicesArray,
            state,
            queueOrder,
            latestAttempt,
            refusedAttempt,
            product,
            cpuMillis,
            memoryMiB,
            lane,
            servicesArray,
            state,
            queueOrder,
        )
    }

    fun listByState(state: String): List<StoredAdmission> {
        if (!isOn(ADMISSIONS_FLAG, flags)) return emptyList()
        return jdbc.query(
            "SELECT * FROM admissions WHERE state = ? ORDER BY queue_order",
            RowMapper { rs, _ -> toStoredAdmission(rs) },
            state,
        )
    }

    fun markReleased(sandboxId: String, latestAttempt: Int, refusedAttempt: Int?) {
        if (!isOn(ADMISSIONS_FLAG, flags)) return
        jdbc.update(
            "UPDATE admissions SET state = 'released', latest_attempt = ?, refused_attempt = ? WHERE sandbox_id = ?",
            latestAttempt,
            refusedAttempt,
            sandboxId,
        )
    }

    private fun toStoredAdmission(rs: ResultSet): StoredAdmission =
        StoredAdmission(
            sandboxId = rs.getString("sandbox_id"),
            latestAttempt = rs.getInt("latest_attempt"),
            refusedAttempt = rs.getInt("refused_attempt").let { if (rs.wasNull()) null else it },
            product = rs.getString("product"),
            cpuMillis = rs.getInt("cpu_millis"),
            memoryMiB = rs.getInt("memory_mib"),
            lane = rs.getString("lane"),
            services = (rs.getArray("services").array as Array<*>).map { it.toString() },
            state = rs.getString("state"),
            queueOrder = rs.getInt("queue_order"),
        )

    private companion object {
        const val ADMISSIONS_FLAG = "lanes-weights"

        const val UPSERT_SQL =
            """
            INSERT INTO admissions (sandbox_id, latest_attempt, refused_attempt, product, cpu_millis,
                memory_mib, lane, services, state, queue_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (sandbox_id) DO UPDATE SET
                latest_attempt = EXCLUDED.latest_attempt,
                refused_attempt = EXCLUDED.refused_attempt,
                product = EXCLUDED.product,
                cpu_millis = EXCLUDED.cpu_millis,
                memory_mib = EXCLUDED.memory_mib,
                lane = EXCLUDED.lane,
                services = EXCLUDED.services,
                state = EXCLUDED.state,
                queue_order = EXCLUDED.queue_order
            """
    }
}
