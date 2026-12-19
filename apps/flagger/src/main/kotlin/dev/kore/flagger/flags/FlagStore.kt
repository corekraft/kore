package dev.kore.flagger.flags

import dev.kore.flagger.evaluation.MAX_PERCENTAGE
import org.jdbi.v3.core.Jdbi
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
class FlagStore(private val jdbi: Jdbi) {
    fun find(app: String, flag: String, forUpdate: Boolean = false): FlagState? =
        jdbi.withHandle<FlagState?, Exception> { handle ->
            handle.createQuery("SELECT $COLUMNS FROM flags WHERE app = :app AND flag = :flag" + if (forUpdate) " FOR UPDATE" else "")
                .bind("app", app)
                .bind("flag", flag)
                .map { rs, _ -> stateOf(rs) }
                .findOne().orElse(null)
        }

    fun list(app: String): List<FlagState> =
        jdbi.withHandle<List<FlagState>, Exception> { handle ->
            handle.createQuery("SELECT $COLUMNS FROM flags WHERE app = :app ORDER BY flag")
                .bind("app", app)
                .map { rs, _ -> stateOf(rs) }
                .list()
        }

    private fun stateOf(rs: java.sql.ResultSet): FlagState =
        FlagState(
            rs.getString("app"), rs.getString("flag"), rs.getString("kind"), rs.getString("source"), rs.getString("owner"),
            rs.getString("safety_pattern"), rs.getObject("expires_on", java.time.LocalDate::class.java),
            rs.getString("digest"), rs.getInt("stage"), rs.getLong("revision"),
            rs.getObject("stage_clock_starts_at", OffsetDateTime::class.java),
            rs.getInt("max_percentage"), rs.getObject("percentage") as Int?,
        )

    fun insert(state: FlagState, at: OffsetDateTime) {
        FlagRules.requireKind(state.kind)
        FlagRules.requireSource(state.source)
        FlagRules.requireMaxPercentage(state.maxPercentage)
        jdbi.withHandle<Unit, Exception> { handle ->
            handle.createUpdate(
                "INSERT INTO flags (app, flag, kind, source, owner, safety_pattern, expires_on, digest, stage, revision, declared_at, stage_clock_starts_at, max_percentage) " +
                    "VALUES (:app, :flag, :kind, :source, :owner, :pattern, :expires, :digest, 0, 1, :at, :clock, :maximum)",
            )
                .bind("app", state.app).bind("flag", state.flag).bind("kind", state.kind).bind("source", state.source).bind("owner", state.owner)
                .bind("pattern", state.safetyPattern).bind("expires", state.expiresOn).bind("digest", state.digest)
                .bind("at", at).bindByType("clock", state.stageClockStartsAt, OffsetDateTime::class.java).bind("maximum", state.maxPercentage)
                .execute()
        }
    }

    fun setPercentage(app: String, flag: String, percentage: Int) {
        jdbi.withHandle<Unit, Exception> { handle ->
            handle.inTransaction<Unit, Exception> { tx ->
                val maximum: Int? = tx.createQuery("SELECT max_percentage FROM flags WHERE app = :app AND flag = :flag FOR UPDATE")
                    .bind("app", app).bind("flag", flag)
                    .map { rs, _ -> rs.getInt(1) }
                    .findOne().orElse(null)
                if (maximum != null) FlagRules.requirePercentage(percentage, maximum)
                tx.createUpdate("UPDATE flags SET percentage = :percentage WHERE app = :app AND flag = :flag")
                    .bind("percentage", percentage).bind("app", app).bind("flag", flag).execute()
            }
        }
    }

    companion object {
        private const val COLUMNS =
            "app, flag, kind, source, owner, safety_pattern, expires_on, digest, stage, revision, stage_clock_starts_at, max_percentage, percentage"

        private fun countsForClock(since: OffsetDateTime, endedAt: OffsetDateTime?, clockStart: OffsetDateTime, now: OffsetDateTime): Boolean =
            since.isBefore(now) && (endedAt == null || endedAt.isAfter(clockStart))
    }

    fun setStage(app: String, flag: String, stage: Int, clockStartsAt: OffsetDateTime?, revision: Long) {
        FlagRules.requireStage(stage)
        jdbi.withHandle<Unit, Exception> { handle ->
            handle.createUpdate("UPDATE flags SET stage = :stage, revision = :revision, stage_clock_starts_at = :clock WHERE app = :app AND flag = :flag")
                .bind("stage", stage).bind("revision", revision).bindByType("clock", clockStartsAt, OffsetDateTime::class.java)
                .bind("app", app).bind("flag", flag).execute()
        }
    }

    fun setRevision(app: String, flag: String, revision: Long) {
        jdbi.withHandle<Unit, Exception> { handle ->
            handle.createUpdate("UPDATE flags SET revision = :revision WHERE app = :app AND flag = :flag")
                .bind("revision", revision).bind("app", app).bind("flag", flag).execute()
        }
    }

    fun replaceAudience(app: String, flag: String, subjectRef: ByteArray, endsAt: OffsetDateTime, testUser: Boolean, addedBy: String, at: OffsetDateTime) {
        AudienceRules.requireRow("user", null, subjectRef)
        jdbi.withHandle<Unit, Exception> { handle ->
            handle.createUpdate("DELETE FROM audiences WHERE app = :app AND flag = :flag AND kind = 'user'")
                .bind("app", app).bind("flag", flag).execute()
            handle.createUpdate(
                "INSERT INTO audiences (app, flag, kind, subject_ref, ends_at, is_test_user, added_by, added_at) " +
                    "VALUES (:app, :flag, 'user', :ref, :ends, :testUser, :by, :at)",
            )
                .bind("app", app).bind("flag", flag).bind("ref", subjectRef).bind("ends", endsAt).bind("testUser", testUser)
                .bind("by", addedBy).bind("at", at)
                .execute()
        }
    }

    fun replaceGroup(app: String, flag: String, group: String, members: List<GroupMember>, addedBy: String, at: OffsetDateTime) {
        members.forEach { AudienceRules.requireRow("group", group, it.subjectRef) }
        jdbi.withHandle<Unit, Exception> { handle ->
            handle.createUpdate("DELETE FROM audiences WHERE app = :app AND flag = :flag AND kind = 'group'")
                .bind("app", app).bind("flag", flag).execute()
            members.forEach { member ->
                handle.createUpdate(
                    "INSERT INTO audiences (app, flag, kind, group_name, subject_ref, ends_at, added_by, added_at) " +
                        "VALUES (:app, :flag, 'group', :group, :ref, :ends, :by, :at)",
                )
                    .bind("app", app).bind("flag", flag).bind("group", group).bind("ref", member.subjectRef).bind("ends", member.endsAt)
                    .bind("by", addedBy).bind("at", at)
                    .execute()
            }
        }
    }

    fun endAudienceRows(app: String, flag: String, changeId: Long, endsAt: OffsetDateTime): Int =
        jdbi.withHandle<Int, Exception> { handle ->
            handle.createUpdate(
                "UPDATE audiences SET ends_at = LEAST(ends_at, :endsAt) " +
                    "WHERE app = :app AND flag = :flag AND added_at = (SELECT at FROM changes WHERE id = :changeId)",
            )
                .bind("app", app).bind("flag", flag).bind("changeId", changeId).bind("endsAt", endsAt)
                .execute()
        }

    fun liveAudienceCount(app: String, flag: String, now: OffsetDateTime): Int =
        jdbi.withHandle<Int, Exception> { handle ->
            handle.createQuery("SELECT ends_at FROM audiences WHERE app = :app AND flag = :flag AND kind = 'user'")
                .bind("app", app).bind("flag", flag)
                .map { rs, _ -> rs.getObject("ends_at", OffsetDateTime::class.java) }
                .list()
                .count { it.isAfter(now) }
        }

    fun liveGroupCount(app: String, flag: String, now: OffsetDateTime): Int =
        jdbi.withHandle<Int, Exception> { handle ->
            handle.createQuery("SELECT ends_at FROM audiences WHERE app = :app AND flag = :flag AND kind = 'group'")
                .bind("app", app).bind("flag", flag)
                .map { rs, _ -> rs.getObject("ends_at", OffsetDateTime::class.java) }
                .list()
                .count { it.isAfter(now) }
        }

    fun deleteSubject(subjectRef: ByteArray): Int =
        jdbi.withHandle<Int, Exception> { handle ->
            handle.createUpdate("DELETE FROM audiences WHERE subject_ref = :ref")
                .bind("ref", subjectRef)
                .execute()
        }

    fun holdPeriods(clockStart: OffsetDateTime, now: OffsetDateTime): List<Pair<OffsetDateTime, OffsetDateTime?>> =
        jdbi.withHandle<List<Pair<OffsetDateTime, OffsetDateTime?>>, Exception> { handle ->
            handle.createQuery("SELECT since, ended_at FROM hold_all_periods")
                .map { rs, _ ->
                    rs.getObject("since", OffsetDateTime::class.java) to rs.getObject("ended_at", OffsetDateTime::class.java)
                }
                .list()
                .filter { (since, endedAt) -> countsForClock(since, endedAt, clockStart, now) }
        }
}
