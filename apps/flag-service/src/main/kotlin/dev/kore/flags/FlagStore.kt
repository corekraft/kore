package dev.kore.flags

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import java.time.OffsetDateTime

data class FlagState(
    val app: String,
    val flag: String,
    val kind: String,
    val source: String,
    val owner: String,
    val safetyPattern: String,
    val expiresOn: java.time.LocalDate,
    val digest: String,
    val stage: Int,
    val revision: Long,
    val stageClockStartsAt: OffsetDateTime?,
)

@Component
class FlagStore(private val jdbc: JdbcClient) {
    fun find(app: String, flag: String, forUpdate: Boolean = false): FlagState? =
        jdbc.sql(
            "SELECT app, flag, kind, source, owner, safety_pattern, expires_on, digest, stage, revision, stage_clock_starts_at " +
                "FROM flags WHERE app = :app AND flag = :flag" + if (forUpdate) " FOR UPDATE" else "",
        )
            .param("app", app)
            .param("flag", flag)
            .query { rs, _ ->
                FlagState(
                    rs.getString("app"), rs.getString("flag"), rs.getString("kind"), rs.getString("source"), rs.getString("owner"),
                    rs.getString("safety_pattern"), rs.getObject("expires_on", java.time.LocalDate::class.java),
                    rs.getString("digest"), rs.getInt("stage"), rs.getLong("revision"),
                    rs.getObject("stage_clock_starts_at", OffsetDateTime::class.java),
                )
            }
            .optional()
            .orElse(null)

    fun insert(state: FlagState, at: OffsetDateTime) {
        jdbc.sql(
            "INSERT INTO flags (app, flag, kind, source, owner, safety_pattern, expires_on, digest, stage, revision, declared_at) " +
                "VALUES (:app, :flag, :kind, :source, :owner, :pattern, :expires, :digest, 0, 1, :at)",
        )
            .param("app", state.app).param("flag", state.flag).param("kind", state.kind).param("source", state.source).param("owner", state.owner)
            .param("pattern", state.safetyPattern).param("expires", state.expiresOn).param("digest", state.digest)
            .param("at", at)
            .update()
    }
}
