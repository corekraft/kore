package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.sql.ResultSet
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

const val MAX_REQUEST_ID_LENGTH = 64

class IdempotencyKeyReused(message: String) : IllegalArgumentException(message)

class ClaimStore(private val jdbc: JdbcTemplate, private val flags: FlagSource) {
    fun open(leaf: Int, sandbox: String, role: Role, requestId: String): ClaimOutcome {
        requireFlagOn()
        require(requestId.isNotBlank()) {
            "The request ID is blank. Send the same request ID on every retry of one open, and a new one for each new open."
        }
        require(requestId.length <= MAX_REQUEST_ID_LENGTH) {
            "The request ID is longer than $MAX_REQUEST_ID_LENGTH characters. Send a shorter request ID for this open."
        }
        return try {
            val key = jdbc.queryForObject(OPEN_SQL, String::class.java, leaf, leaf, sandbox, role.wire, requestId)!!
            ClaimOutcome.Done(byKey(key)!!, created = true)
        } catch (clash: DuplicateKeyException) {
            val message = clash.message.orEmpty()
            when {
                message.contains(REQUEST_INDEX) ->
                    sameRequestOrThrow(byRequest(requestId) ?: throw clash, leaf, sandbox, role, requestId)
                message.contains(LEAF_INDEX) ->
                    byRequest(requestId)?.let { sameRequestOrThrow(it, leaf, sandbox, role, requestId) }
                        ?: sameOpenClaim(leaf, sandbox, role)?.let { ClaimOutcome.Done(it) }
                        ?: ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED)
                else -> throw clash
            }
        }
    }

    private fun sameRequestOrThrow(stored: Claim, leaf: Int, sandbox: String, role: Role, requestId: String): ClaimOutcome.Done {
        if (stored.leaf != leaf || stored.sandbox != sandbox || stored.role != role) {
            throw IdempotencyKeyReused(
                "Idempotency-Key $requestId already opened claim ${stored.key} for leaf ${stored.leaf}, sandbox ${stored.sandbox} " +
                    "and role ${stored.role.wire}. This call asks for leaf $leaf, sandbox $sandbox and role ${role.wire}. " +
                    "Send a new Idempotency-Key for a new request."
            )
        }
        return ClaimOutcome.Done(stored)
    }

    private fun sameOpenClaim(leaf: Int, sandbox: String, role: Role): Claim? =
        list(ClaimFilter(open = true, leaf = leaf)).singleOrNull { it.sandbox == sandbox && it.role == role }

    private fun byRequest(requestId: String): Claim? = select(" AND o.request_id = ?", requestId).singleOrNull()

    fun end(key: String, reason: EndReason): ClaimOutcome {
        requireFlagOn()
        val claim = byKey(key) ?: return ClaimOutcome.Refused(ClaimRefusal.CLAIM_NOT_FOUND)
        if (claim.endedAt != null) return endedWith(claim, reason)
        return try {
            jdbc.update(END_SQL, reason.wire, key)
            ClaimOutcome.Done(byKey(key)!!)
        } catch (clash: DuplicateKeyException) {
            if (!clash.message.orEmpty().contains(END_INDEX)) throw clash
            endedWith(byKey(key)!!, reason)
        }
    }

    private fun endedWith(ended: Claim, reason: EndReason): ClaimOutcome =
        if (ended.endReason == reason) ClaimOutcome.Done(ended) else ClaimOutcome.Refused(ClaimRefusal.CLAIM_ALREADY_ENDED)

    fun byKey(key: String): Claim? = select(" AND o.claim_key = ?", key).singleOrNull()

    fun byLeaf(leaf: Int): List<Claim> = select(" AND o.leaf = ?", leaf)

    fun list(filter: ClaimFilter = ClaimFilter()): List<Claim> {
        val where = StringBuilder()
        val args = mutableListOf<Any>()
        filter.open?.let { where.append(if (it) " AND e.row_id IS NULL" else " AND e.row_id IS NOT NULL") }
        filter.leaf?.let {
            where.append(" AND o.leaf = ?")
            args += it
        }
        return select(where.toString(), *args.toTypedArray())
    }

    private fun select(where: String, vararg args: Any): List<Claim> {
        requireFlagOn()
        return jdbc.query("$SELECT_SQL$where ORDER BY o.row_id", RowMapper { rs, _ -> toClaim(rs) }, *args)
    }

    private fun requireFlagOn() {
        if (!isOn(CLAIMS_FLAG, flags)) throw ClaimsFlagOff()
    }

    private fun toClaim(rs: ResultSet): Claim =
        Claim(
            key = rs.getString("claim_key"),
            leaf = rs.getInt("leaf"),
            sandbox = rs.getString("sandbox"),
            role = Role.entries.single { it.wire == rs.getString("role") },
            startedAt = rs.getTimestamp("started_at").toInstant(),
            endedAt = rs.getTimestamp("ended_at")?.toInstant(),
            endReason = rs.getString("end_reason")?.let { wire -> EndReason.entries.single { it.wire == wire } },
        )

    private companion object {
        const val CLAIMS_FLAG = "lanes-claims"
        const val LEAF_INDEX = "claims_one_open_claim_per_leaf"
        const val REQUEST_INDEX = "claims_one_open_row_per_request"
        const val END_INDEX = "claims_one_end_row_per_key"

        const val OPEN_SQL =
            """
            INSERT INTO claims (kind, claim_key, leaf, generation, sandbox, role, request_id)
            SELECT 'open', 'c-' || nextval('claim_key_seq'), CAST(? AS integer),
                   (SELECT count(*) FROM claims WHERE kind = 'end' AND leaf = CAST(? AS integer)) + 1,
                   CAST(? AS text), CAST(? AS text), CAST(? AS text)
            RETURNING claim_key
            """

        const val END_SQL =
            """
            INSERT INTO claims (kind, claim_key, leaf, reason)
            SELECT 'end', claim_key, leaf, CAST(? AS text)
            FROM claims WHERE kind = 'open' AND claim_key = ?
            """

        const val SELECT_SQL =
            """
            SELECT o.claim_key, o.leaf, o.sandbox, o.role,
                   o.recorded_at AS started_at, e.recorded_at AS ended_at, e.reason AS end_reason
            FROM claims o
            LEFT JOIN claims e ON e.kind = 'end' AND e.claim_key = o.claim_key
            WHERE o.kind = 'open'
            """
    }
}
