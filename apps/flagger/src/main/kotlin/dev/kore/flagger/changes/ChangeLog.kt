package dev.kore.flagger.changes

import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import org.jdbi.v3.core.Handle
import org.jdbi.v3.core.Jdbi
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import java.security.MessageDigest
import java.sql.ResultSet
import java.time.OffsetDateTime
import java.time.temporal.ChronoUnit

data class ChangeRow(
    val app: String,
    val flag: String,
    val kind: String,
    val at: OffsetDateTime,
    val caller: Caller,
    val reason: String,
    val proofJson: String?,
    val audienceCount: Int?,
    val fromStage: Int?,
    val toStage: Int?,
    val revisionAfter: Long,
    val idempotencyKey: String,
    val requestHash: String,
    val responseStatus: Int,
    val responseJson: String,
    val lane: String? = null,
)

data class StoredResult(val id: Long, val requestHash: String, val status: Int, val body: String)

data class HistoryRow(
    val changeId: Long,
    val kind: String,
    val at: OffsetDateTime,
    val actor: String,
    val role: String,
    val reason: String,
    val proofJson: String?,
    val fromStage: Int?,
    val toStage: Int?,
)

data class LatestChange(val id: Long, val kind: String, val fromStage: Int?, val toStage: Int?)

data class PlacedHold(
    val id: Long,
    val app: String,
    val flag: String,
    val actor: String,
    val role: String,
    val reason: String,
    val released: Boolean,
)

@Component
class ChangeLog(private val jdbi: Jdbi, private val json: JsonMapper) {
    fun holdById(id: Long): PlacedHold? =
        jdbi.withHandle<PlacedHold?, Exception> { handle ->
            val hold =
                handle.createQuery("$HOLD_ROWS AND h.id = :id")
                    .bind("id", id)
                    .map { rs, _ -> placedHold(rs, released = false) }
                    .findOne().orElse(null)
                    ?: return@withHandle null
            hold.copy(released = hold.id.toString() in releasedHoldIds(handle, hold.app))
        }

    fun standingHoldOn(app: String, flag: String): PlacedHold? =
        jdbi.withHandle<PlacedHold?, Exception> { handle ->
            val holds =
                handle.createQuery("$HOLD_ROWS AND h.app = :app AND h.flag = :flag ORDER BY h.id DESC")
                    .bind("app", app)
                    .bind("flag", flag)
                    .map { rs, _ -> placedHold(rs, released = false) }
                    .list()
            standing(holds, releasedHoldIds(handle, app))
        }

    private fun releasedHoldIds(handle: Handle, app: String): Set<String> =
        handle.createQuery("SELECT proof FROM changes WHERE app = :app AND kind = 'release'")
            .bind("app", app)
            .map { rs, _ -> holdIdOf(rs.getString(1)) }
            .list()
            .filterNotNull()
            .toSet()

    private fun holdIdOf(proof: String?): String? = fieldOf(proof, "hold_id")

    private fun recordIdOf(proof: String?): String? = fieldOf(proof, "record_id")

    private fun fieldOf(proof: String?, field: String): String? {
        if (proof == null) return null
        check(proof.isNotBlank()) {
            "A change proof is blank, so it holds no JSON object. Write the proof as a JSON object, such as {\"$field\":12}, or store null."
        }
        return json.readTree(proof).path(field).takeUnless { it.isNull || it.isMissingNode }?.asText()
    }

    fun lock() {
        jdbi.withHandle<Unit, Exception> { handle ->
            handle.createQuery("SELECT pg_advisory_xact_lock(:lock)")
                .bind("lock", CHAIN_LOCK)
                .map { _, _ -> Unit }
                .one()
        }
    }

    fun replayOf(app: String, idempotencyKey: String): StoredResult? =
        jdbi.withHandle<StoredResult?, Exception> { handle ->
            handle.createQuery("SELECT id, request_hash, response_status, response FROM changes WHERE app = :app AND idempotency_key = :key")
                .bind("app", app)
                .bind("key", idempotencyKey)
                .map { rs, _ -> StoredResult(rs.getLong("id"), rs.getString("request_hash"), rs.getInt("response_status"), rs.getString("response")) }
                .findOne().orElse(null)
        }

    fun append(row: ChangeRow): Long {
        ChangeKinds.requireKnown(row.kind)
        return jdbi.withHandle<Long, Exception> { handle ->
            val previous: ByteArray? =
                handle.createQuery("SELECT row_hash FROM changes ORDER BY id DESC LIMIT 1")
                    .map { rs, _ -> rs.getBytes(1) }
                    .findOne().orElse(null)
            val at = row.at.truncatedTo(ChronoUnit.MILLIS)
            val hashed = row.copy(at = at)
            handle.createQuery(
                """
                INSERT INTO changes (app, flag, kind, at, actor, role, reason, proof, audience_count, from_stage, to_stage,
                    revision_after, idempotency_key, request_hash, response_status, response, prev_hash, row_hash, lane)
                VALUES (:app, :flag, :kind, :at, :actor, :role, :reason, :proof, :audienceCount, :fromStage, :toStage,
                    :revisionAfter, :idempotencyKey, :requestHash, :responseStatus, :response, :prev, :hash, :lane)
                RETURNING id
                """.trimIndent(),
            )
                .bind("app", row.app)
                .bind("flag", row.flag)
                .bind("kind", row.kind)
                .bind("at", at)
                .bind("actor", row.caller.actor)
                .bind("role", row.caller.role.label)
                .bind("reason", row.reason)
                .bindByType("proof", row.proofJson, String::class.java)
                .bindByType("audienceCount", row.audienceCount, Int::class.javaObjectType)
                .bindByType("fromStage", row.fromStage, Int::class.javaObjectType)
                .bindByType("toStage", row.toStage, Int::class.javaObjectType)
                .bind("revisionAfter", row.revisionAfter)
                .bind("idempotencyKey", row.idempotencyKey)
                .bind("requestHash", row.requestHash)
                .bind("responseStatus", row.responseStatus)
                .bind("response", row.responseJson)
                .bindByType("prev", previous, ByteArray::class.java)
                .bind("hash", rowHash(previous, hashed))
                .bindByType("lane", row.lane, String::class.java)
                .mapTo(Long::class.javaObjectType)
                .one()
        }
    }

    fun retryNaming(app: String, flag: String, recordId: Long): Boolean =
        jdbi.withHandle<Boolean, Exception> { handle ->
            handle.createQuery("SELECT proof FROM changes WHERE app = :app AND flag = :flag AND kind = 'retry'")
                .bind("app", app)
                .bind("flag", flag)
                .map { rs, _ -> rs.getString(1) }
                .list()
                .any { recordIdOf(it) == recordId.toString() }
        }

    fun hasHistoryOf(app: String, flag: String): Boolean =
        jdbi.withHandle<Boolean, Exception> { handle ->
            handle.createQuery("SELECT kind FROM changes WHERE app = :app AND flag = :flag")
                .bind("app", app)
                .bind("flag", flag)
                .map { rs, _ -> rs.getString(1) }
                .list()
                .any { it != "declare" }
        }

    fun historyOf(app: String, flag: String): List<HistoryRow> =
        jdbi.withHandle<List<HistoryRow>, Exception> { handle ->
            handle.createQuery("SELECT id, kind, at, actor, role, reason, proof, from_stage, to_stage FROM changes WHERE app = :app AND flag = :flag ORDER BY id")
                .bind("app", app)
                .bind("flag", flag)
                .map { rs, _ ->
                    HistoryRow(
                        rs.getLong("id"), rs.getString("kind"), rs.getObject("at", OffsetDateTime::class.java), rs.getString("actor"), rs.getString("role"),
                        rs.getString("reason"), rs.getString("proof"),
                        rs.getInt("from_stage").takeUnless { rs.wasNull() },
                        rs.getInt("to_stage").takeUnless { rs.wasNull() },
                    )
                }
                .list()
        }

    fun latestChange(app: String, flag: String): LatestChange? =
        jdbi.withHandle<LatestChange?, Exception> { handle ->
            handle.createQuery("SELECT id, kind, from_stage, to_stage FROM changes WHERE app = :app AND flag = :flag AND kind <> 'stage-record' ORDER BY id DESC LIMIT 1")
                .bind("app", app)
                .bind("flag", flag)
                .map { rs, _ ->
                    LatestChange(
                        rs.getLong("id"), rs.getString("kind"),
                        rs.getInt("from_stage").takeUnless { rs.wasNull() },
                        rs.getInt("to_stage").takeUnless { rs.wasNull() },
                    )
                }
                .findOne().orElse(null)
        }

    fun firstBrokenRow(): Long? =
        jdbi.withHandle<Long?, Exception> { handle ->
            var previous: ByteArray? = null
            var broken: Long? = null
            handle.createQuery(
                "SELECT id, app, flag, kind, at, actor, role, reason, proof, audience_count, from_stage, to_stage, revision_after, " +
                    "idempotency_key, request_hash, response_status, response, prev_hash, row_hash, lane FROM changes ORDER BY id",
            ).map { rs, _ ->
                if (broken == null) {
                    val row =
                        ChangeRow(
                            rs.getString("app"), rs.getString("flag"), rs.getString("kind"),
                            rs.getObject("at", OffsetDateTime::class.java),
                            Caller(rs.getString("actor"), Role.entries.first { it.label == rs.getString("role") }, null),
                            rs.getString("reason"), rs.getString("proof"),
                            rs.getInt("audience_count").takeUnless { rs.wasNull() },
                            rs.getInt("from_stage").takeUnless { rs.wasNull() },
                            rs.getInt("to_stage").takeUnless { rs.wasNull() },
                            rs.getLong("revision_after"), rs.getString("idempotency_key"), rs.getString("request_hash"),
                            rs.getInt("response_status"), rs.getString("response"), lane = rs.getString("lane"),
                        )
                    val linked = rs.getBytes("prev_hash").let { it?.contentEquals(previous ?: ByteArray(0)) ?: (previous == null) }
                    val stored = rs.getBytes("row_hash")
                    if (!linked || !stored.contentEquals(rowHash(previous, row))) broken = rs.getLong("id")
                    previous = stored
                }
            }.list()
            broken
        }

    companion object {
        const val CHAIN_LOCK = 2_905_291L

        private const val HOLD_ROWS = "SELECT h.id, h.app, h.flag, h.actor, h.role, h.reason FROM changes h WHERE h.kind = 'hold'"

        private fun placedHold(rs: ResultSet, released: Boolean) =
            PlacedHold(
                rs.getLong("id"), rs.getString("app"), rs.getString("flag"), rs.getString("actor"),
                rs.getString("role"), rs.getString("reason"), released,
            )

        fun standing(holds: List<PlacedHold>, released: Set<String>): PlacedHold? =
            holds.firstOrNull { it.id.toString() !in released }

        fun rowHash(previous: ByteArray?, row: ChangeRow): ByteArray {
            val digest = MessageDigest.getInstance("SHA-256")
            digest.update(previous ?: ByteArray(0))
            val fields =
                listOf(
                    row.app, row.flag, row.kind, row.at.toInstant().toEpochMilli().toString(), row.caller.actor,
                    row.caller.role.label, row.reason, row.proofJson, row.audienceCount, row.fromStage, row.toStage,
                    row.revisionAfter, row.idempotencyKey, row.requestHash, row.responseStatus, row.responseJson,
                ) + listOfNotNull(row.lane)
            fields.forEach {
                digest.update((it?.toString() ?: "\u0000null").toByteArray())
                digest.update(0x1f)
            }
            return digest.digest()
        }
    }
}
