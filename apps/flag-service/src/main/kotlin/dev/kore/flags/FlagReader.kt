package dev.kore.flags

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import java.time.Instant

data class Snapshot(
    val source: String,
    val kind: String,
    val stage: Int,
    val audience: Map<String, Instant>,
    val groupAudience: Map<String, Instant> = emptyMap(),
)

@Component
class FlagReader(private val jdbc: JdbcClient) {
    fun snapshot(app: String, flag: String): Snapshot? {
        val row =
            jdbc.sql("SELECT source, kind, stage FROM flags WHERE app = :app AND flag = :flag")
                .param("app", app).param("flag", flag)
                .query { rs, _ -> Triple(rs.getString(1), rs.getString(2), rs.getInt(3)) }
                .optional().orElse(null) ?: return null
        val audience =
            jdbc.sql("SELECT encode(subject_ref, 'hex'), ends_at FROM audiences WHERE app = :app AND flag = :flag AND kind = 'user'")
                .param("app", app).param("flag", flag)
                .query { rs, _ -> rs.getString(1) to rs.getTimestamp(2).toInstant() }
                .list().toMap()
        val groupAudience =
            jdbc.sql("SELECT encode(subject_ref, 'hex'), max(ends_at) FROM audiences WHERE app = :app AND flag = :flag AND kind = 'group' GROUP BY subject_ref")
                .param("app", app).param("flag", flag)
                .query { rs, _ -> rs.getString(1) to rs.getTimestamp(2).toInstant() }
                .list().toMap()
        return Snapshot(row.first, row.second, row.third, audience, groupAudience)
    }
}
