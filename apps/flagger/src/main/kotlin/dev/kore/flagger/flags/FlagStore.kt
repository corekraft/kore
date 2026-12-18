package dev.kore.flagger.flags

import dev.kore.flagger.evaluation.MAX_PERCENTAGE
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
    val maxPercentage: Int = MAX_PERCENTAGE,
    val percentage: Int? = null,
)

data class GroupMember(val subjectRef: ByteArray, val endsAt: OffsetDateTime)

@Component
class FlagStore(private val jdbc: JdbcClient) {
    fun find(app: String, flag: String, forUpdate: Boolean = false): FlagState? =
        jdbc.sql("SELECT $COLUMNS FROM flags WHERE app = :app AND flag = :flag" + if (forUpdate) " FOR UPDATE" else "")
            .param("app", app)
            .param("flag", flag)
            .query { rs, _ -> stateOf(rs) }
            .optional()
            .orElse(null)

    fun list(app: String): List<FlagState> =
        jdbc.sql("SELECT $COLUMNS FROM flags WHERE app = :app ORDER BY flag")
            .param("app", app)
            .query { rs, _ -> stateOf(rs) }
            .list()

    private fun stateOf(rs: java.sql.ResultSet): FlagState =
        FlagState(
            rs.getString("app"), rs.getString("flag"), rs.getString("kind"), rs.getString("source"), rs.getString("owner"),
            rs.getString("safety_pattern"), rs.getObject("expires_on", java.time.LocalDate::class.java),
            rs.getString("digest"), rs.getInt("stage"), rs.getLong("revision"),
            rs.getObject("stage_clock_starts_at", OffsetDateTime::class.java),
            rs.getInt("max_percentage"), rs.getObject("percentage") as Int?,
        )

    fun insert(state: FlagState, at: OffsetDateTime) {
        jdbc.sql(
            "INSERT INTO flags (app, flag, kind, source, owner, safety_pattern, expires_on, digest, stage, revision, declared_at, stage_clock_starts_at, max_percentage) " +
                "VALUES (:app, :flag, :kind, :source, :owner, :pattern, :expires, :digest, 0, 1, :at, :clock, :maximum)",
        )
            .param("app", state.app).param("flag", state.flag).param("kind", state.kind).param("source", state.source).param("owner", state.owner)
            .param("pattern", state.safetyPattern).param("expires", state.expiresOn).param("digest", state.digest)
            .param("at", at).param("clock", state.stageClockStartsAt).param("maximum", state.maxPercentage)
            .update()
    }

    fun setPercentage(app: String, flag: String, percentage: Int) {
        jdbc.sql("UPDATE flags SET percentage = :percentage WHERE app = :app AND flag = :flag")
            .param("percentage", percentage).param("app", app).param("flag", flag).update()
    }

    companion object {
        private const val COLUMNS =
            "app, flag, kind, source, owner, safety_pattern, expires_on, digest, stage, revision, stage_clock_starts_at, max_percentage, percentage"
    }

    fun setStage(app: String, flag: String, stage: Int, clockStartsAt: OffsetDateTime?) {
        jdbc.sql("UPDATE flags SET stage = :stage, revision = revision + 1, stage_clock_starts_at = :clock WHERE app = :app AND flag = :flag")
            .param("stage", stage).param("clock", clockStartsAt).param("app", app).param("flag", flag).update()
    }

    fun bumpRevision(app: String, flag: String) {
        jdbc.sql("UPDATE flags SET revision = revision + 1 WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).update()
    }

    fun replaceAudience(app: String, flag: String, subjectRef: ByteArray, endsAt: OffsetDateTime, testUser: Boolean, addedBy: String, at: OffsetDateTime) {
        jdbc.sql("DELETE FROM audiences WHERE app = :app AND flag = :flag AND kind = 'user'").param("app", app).param("flag", flag).update()
        jdbc.sql(
            "INSERT INTO audiences (app, flag, kind, subject_ref, ends_at, is_test_user, added_by, added_at) " +
                "VALUES (:app, :flag, 'user', :ref, :ends, :testUser, :by, :at)",
        )
            .param("app", app).param("flag", flag).param("ref", subjectRef).param("ends", endsAt).param("testUser", testUser)
            .param("by", addedBy).param("at", at)
            .update()
    }

    fun replaceGroup(app: String, flag: String, group: String, members: List<GroupMember>, addedBy: String, at: OffsetDateTime) {
        jdbc.sql("DELETE FROM audiences WHERE app = :app AND flag = :flag AND kind = 'group'").param("app", app).param("flag", flag).update()
        members.forEach { member ->
            jdbc.sql(
                "INSERT INTO audiences (app, flag, kind, group_name, subject_ref, ends_at, added_by, added_at) " +
                    "VALUES (:app, :flag, 'group', :group, :ref, :ends, :by, :at)",
            )
                .param("app", app).param("flag", flag).param("group", group).param("ref", member.subjectRef).param("ends", member.endsAt)
                .param("by", addedBy).param("at", at)
                .update()
        }
    }

    fun liveAudienceCount(app: String, flag: String, now: OffsetDateTime): Int =
        jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app AND flag = :flag AND kind = 'user' AND ends_at > :now")
            .param("app", app).param("flag", flag).param("now", now)
            .query(Int::class.java).single()

    fun liveGroupCount(app: String, flag: String, now: OffsetDateTime): Int =
        jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app AND flag = :flag AND kind = 'group' AND ends_at > :now")
            .param("app", app).param("flag", flag).param("now", now)
            .query(Int::class.java).single()

    fun holdPeriods(clockStart: OffsetDateTime, now: OffsetDateTime): List<Pair<OffsetDateTime, OffsetDateTime?>> =
        jdbc.sql("SELECT since, ended_at FROM hold_all_periods WHERE since < :now AND (ended_at IS NULL OR ended_at > :clockStart)")
            .param("now", now).param("clockStart", clockStart)
            .query { rs, _ ->
                rs.getObject("since", OffsetDateTime::class.java) to rs.getObject("ended_at", OffsetDateTime::class.java)
            }
            .list()
}
