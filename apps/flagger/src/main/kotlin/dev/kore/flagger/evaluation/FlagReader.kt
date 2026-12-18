package dev.kore.flagger.evaluation

import org.jdbi.v3.core.Jdbi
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
class FlagReader(private val jdbi: Jdbi) {
    fun snapshot(app: String, flag: String): Snapshot? =
        jdbi.withHandle<Snapshot?, Exception> { handle ->
            val row =
                handle.createQuery("SELECT source, kind, stage, percentage FROM flags WHERE app = :app AND flag = :flag")
                    .bind("app", app).bind("flag", flag)
                    .map { rs, _ -> FlagRow(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getObject(4) as Int?) }
                    .findOne().orElse(null) ?: return@withHandle null
            val audience =
                handle.createQuery("SELECT encode(subject_ref, 'hex'), ends_at FROM audiences WHERE app = :app AND flag = :flag AND kind = 'user'")
                    .bind("app", app).bind("flag", flag)
                    .map { rs, _ -> rs.getString(1) to rs.getTimestamp(2).toInstant() }
                    .list().toMap()
            val groupAudience =
                handle.createQuery("SELECT encode(subject_ref, 'hex'), max(ends_at) FROM audiences WHERE app = :app AND flag = :flag AND kind = 'group' GROUP BY subject_ref")
                    .bind("app", app).bind("flag", flag)
                    .map { rs, _ -> rs.getString(1) to rs.getTimestamp(2).toInstant() }
                    .list().toMap()
            Snapshot(row.source, row.kind, row.stage, audience, groupAudience, row.percentage)
        }

    private data class FlagRow(val source: String, val kind: String, val stage: Int, val percentage: Int?)
}
