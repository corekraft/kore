package dev.kore.flagger.evaluation

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import java.time.Instant

data class Snapshot(
    val source: String,
    val kind: String,
    val stage: Int,
    val audience: Map<String, Instant>,
    val groupAudience: Map<String, Instant> = emptyMap(),
    val percentage: Int? = null,
)

@Component
class FlagReader(private val jdbc: JdbcClient) {
    fun snapshot(app: String, flag: String): Snapshot? {
        val row =
            jdbc.sql("SELECT source, kind, stage, percentage FROM flags WHERE app = :app AND flag = :flag")
                .param("app", app).param("flag", flag)
                .query { rs, _ -> FlagRow(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getObject(4) as Int?) }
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
        return Snapshot(row.source, row.kind, row.stage, audience, groupAudience, row.percentage)
    }

    private data class FlagRow(val source: String, val kind: String, val stage: Int, val percentage: Int?)
}
