package dev.kore.flagger.changes

import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.sql.ResultSet
import java.time.OffsetDateTime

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
    val kind: String,
    val at: OffsetDateTime,
    val actor: String,
    val role: String,
    val reason: String,
    val proofJson: String?,
    val fromStage: Int?,
    val toStage: Int?,
)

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
class ChangeLog(private val jdbc: JdbcClient) {
    fun holdById(id: Long): PlacedHold? =
        jdbc.sql("$HOLD_ROWS AND h.id = :id")
            .param("id", id)
            .query { rs, _ -> placedHold(rs) }
            .optional()
            .orElse(null)

    fun standingHoldOn(app: String, flag: String): PlacedHold? =
        jdbc.sql("$HOLD_ROWS AND h.app = :app AND h.flag = :flag AND NOT $RELEASED ORDER BY h.id DESC LIMIT 1")
            .param("app", app)
            .param("flag", flag)
            .query { rs, _ -> placedHold(rs) }
            .optional()
            .orElse(null)

    fun lock() {
        jdbc.sql("SELECT pg_advisory_xact_lock(:lock)").param("lock", CHAIN_LOCK).query().singleRow()
    }

    fun replayOf(app: String, idempotencyKey: String): StoredResult? =
        jdbc.sql("SELECT id, request_hash, response_status, response FROM changes WHERE app = :app AND idempotency_key = :key")
            .param("app", app)
            .param("key", idempotencyKey)
            .query { rs, _ -> StoredResult(rs.getLong("id"), rs.getString("request_hash"), rs.getInt("response_status"), rs.getString("response")) }
            .optional()
            .orElse(null)

    fun append(row: ChangeRow): Long {
        val previous =
            jdbc.sql("SELECT row_hash FROM changes ORDER BY id DESC LIMIT 1")
                .query { rs, _ -> rs.getBytes(1) }
                .optional()
                .orElse(null)
        return jdbc.sql(
            """
            INSERT INTO changes (app, flag, kind, at, actor, role, reason, proof, audience_count, from_stage, to_stage,
                revision_after, idempotency_key, request_hash, response_status, response, prev_hash, row_hash, lane)
            VALUES (:app, :flag, :kind, :at, :actor, :role, :reason, :proof, :audienceCount, :fromStage, :toStage,
                :revisionAfter, :idempotencyKey, :requestHash, :responseStatus, :response, :prev, :hash, :lane)
            RETURNING id
            """.trimIndent(),
        )
            .param("app", row.app)
            .param("flag", row.flag)
            .param("kind", row.kind)
            .param("at", row.at)
            .param("actor", row.caller.actor)
            .param("role", row.caller.role.label)
            .param("reason", row.reason)
            .param("proof", row.proofJson)
            .param("audienceCount", row.audienceCount)
            .param("fromStage", row.fromStage)
            .param("toStage", row.toStage)
            .param("revisionAfter", row.revisionAfter)
            .param("idempotencyKey", row.idempotencyKey)
            .param("requestHash", row.requestHash)
            .param("responseStatus", row.responseStatus)
            .param("response", row.responseJson)
            .param("prev", previous)
            .param("hash", rowHash(previous, row))
            .param("lane", row.lane)
            .query(Long::class.java)
            .single()
    }

    fun retryNaming(app: String, flag: String, recordId: Long): Boolean =
        jdbc.sql(
            "SELECT EXISTS (SELECT 1 FROM changes WHERE app = :app AND flag = :flag AND kind = 'retry' " +
                "AND CAST(proof AS jsonb) ->> 'record_id' = CAST(:recordId AS text))",
        )
            .param("app", app)
            .param("flag", flag)
            .param("recordId", recordId)
            .query(Boolean::class.java)
            .single()

    fun hasHistoryOf(app: String, flag: String): Boolean =
        jdbc.sql("SELECT EXISTS (SELECT 1 FROM changes WHERE app = :app AND flag = :flag AND kind <> 'declare')")
            .param("app", app)
            .param("flag", flag)
            .query(Boolean::class.java)
            .single()

    fun historyOf(app: String, flag: String): List<HistoryRow> =
        jdbc.sql("SELECT kind, at, actor, role, reason, proof, from_stage, to_stage FROM changes WHERE app = :app AND flag = :flag ORDER BY id")
            .param("app", app)
            .param("flag", flag)
            .query { rs, _ ->
                HistoryRow(
                    rs.getString("kind"), rs.getObject("at", OffsetDateTime::class.java), rs.getString("actor"), rs.getString("role"),
                    rs.getString("reason"), rs.getString("proof"),
                    rs.getInt("from_stage").takeUnless { rs.wasNull() },
                    rs.getInt("to_stage").takeUnless { rs.wasNull() },
                )
            }
            .list()

    fun firstBrokenRow(): Long? {
        var previous: ByteArray? = null
        var broken: Long? = null
        jdbc.sql(
            "SELECT id, app, flag, kind, at, actor, role, reason, proof, audience_count, from_stage, to_stage, revision_after, " +
                "idempotency_key, request_hash, response_status, response, prev_hash, row_hash, lane FROM changes ORDER BY id",
        ).query { rs, _ ->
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
        return broken
    }

    companion object {
        const val CHAIN_LOCK = 2_905_291L

        private val RELEASED =
            "EXISTS (SELECT 1 FROM changes r WHERE r.app = h.app AND r.kind = 'release' AND CAST(r.proof AS jsonb) ->> 'hold_id' = CAST(h.id AS text))"

        private val HOLD_ROWS =
            "SELECT h.id, h.app, h.flag, h.actor, h.role, h.reason, $RELEASED AS released FROM changes h WHERE h.kind = 'hold'"

        private fun placedHold(rs: ResultSet) =
            PlacedHold(
                rs.getLong("id"), rs.getString("app"), rs.getString("flag"), rs.getString("actor"),
                rs.getString("role"), rs.getString("reason"), rs.getBoolean("released"),
            )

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
