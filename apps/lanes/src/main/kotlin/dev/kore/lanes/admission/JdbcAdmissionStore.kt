package dev.kore.lanes.admission

import java.sql.ResultSet
import java.sql.Timestamp
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import tools.jackson.databind.json.JsonMapper

class JdbcAdmissionStore(private val jdbc: JdbcTemplate) : AdmissionStore {
    override fun load(): List<StoredAdmission> = jdbc.query(LOAD_SQL, ROW_MAPPER)

    override fun save(admission: StoredAdmission) {
        jdbc.update(
            SAVE_SQL,
            admission.sandboxId,
            admission.attempt,
            admission.refusedAttempt,
            admission.state.name.lowercase(),
            admission.order,
            admission.shape?.product,
            admission.shape?.cpuMillis,
            admission.shape?.memoryMiB,
            admission.shape?.lane,
            admission.shape?.services?.let { JSON.writeValueAsString(it) },
            admission.releasedAt?.let { Timestamp.from(it) },
        )
    }

    override fun forget(sandboxId: String) {
        jdbc.update(FORGET_SQL, sandboxId)
    }

    private companion object {
        val JSON = JsonMapper.builder().build()

        val ROW_MAPPER = RowMapper { rs: ResultSet, _: Int -> rs.toStoredAdmission() }

        fun ResultSet.toStoredAdmission(): StoredAdmission {
            val product: String? = getString("product")
            return StoredAdmission(
                sandboxId = getString("sandbox_id"),
                attempt = getInt("attempt"),
                refusedAttempt = getObject("refused_attempt", Int::class.javaObjectType),
                state = AdmissionState.valueOf(getString("state").uppercase()),
                order = getLong("admission_order"),
                shape = product?.let {
                    AdmissionShape(
                        product = it,
                        cpuMillis = getInt("cpu_millis"),
                        memoryMiB = getInt("memory_mib"),
                        lane = getString("lane"),
                        services = JSON.readTree(getString("services")).values().map { node -> node.asString() },
                    )
                },
                releasedAt = getTimestamp("released_at")?.toInstant(),
            )
        }

        const val LOAD_SQL = """
            SELECT sandbox_id, attempt, refused_attempt, state, admission_order,
                   product, cpu_millis, memory_mib, lane, services, released_at
            FROM admissions
            ORDER BY admission_order
        """

        const val SAVE_SQL = """
            INSERT INTO admissions (
                sandbox_id, attempt, refused_attempt, state, admission_order,
                product, cpu_millis, memory_mib, lane, services, released_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (sandbox_id) DO UPDATE SET
                attempt = EXCLUDED.attempt,
                refused_attempt = EXCLUDED.refused_attempt,
                state = EXCLUDED.state,
                admission_order = EXCLUDED.admission_order,
                product = EXCLUDED.product,
                cpu_millis = EXCLUDED.cpu_millis,
                memory_mib = EXCLUDED.memory_mib,
                lane = EXCLUDED.lane,
                services = EXCLUDED.services,
                released_at = EXCLUDED.released_at
        """

        const val FORGET_SQL = "DELETE FROM admissions WHERE sandbox_id = ? AND state = 'released'"
    }
}
