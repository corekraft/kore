package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.sql.ResultSet
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class ClaimStore(private val jdbc: JdbcTemplate, private val flags: FlagSource) {
    fun nextClaimKey(): String {
        requireFlagOn()
        return jdbc.queryForObject(NEXT_KEY_SQL, String::class.java)!!
    }

    fun open(
        leaf: Int,
        sandbox: String,
        role: Role,
        requestId: String,
        holder: String,
        product: String? = null,
    ): ClaimOutcome = openRequest(leaf, sandbox, role, requestId, holder, product, null)

    fun openWithKey(
        leaf: Int,
        sandbox: String,
        role: Role,
        requestId: String,
        claimKey: String,
        holder: String,
    ): ClaimOutcome = openRequest(leaf, sandbox, role, requestId, holder, null, claimKey)

    private fun openRequest(
        leaf: Int,
        sandbox: String,
        role: Role,
        requestId: String,
        holder: String,
        product: String?,
        claimKey: String?,
    ): ClaimOutcome {
        requireFlagOn()
        require(requestId.isNotBlank()) {
            "The request ID is blank. Send the same request ID on every retry of one open, and a new one for each new open."
        }
        require(requestId.length <= MAX_REQUEST_ID_LENGTH) {
            "The request ID is longer than $MAX_REQUEST_ID_LENGTH characters. Send a shorter request ID for this open."
        }
        storedRequest(requestId)?.let { return replay(it, leaf, sandbox, role, product, holder, requestId) }
        val key = claimKey ?: nextClaimKey()
        return try {
            jdbc.queryForObject(
                OPEN_AND_RECORD_SQL,
                String::class.java,
                key,
                leaf,
                leaf,
                sandbox,
                role.wire,
                requestId,
                holder,
                requestId,
                leaf,
                sandbox,
                role.wire,
                product,
                holder,
            )!!
            ClaimOutcome.Done(byKey(key)!!)
        } catch (clash: DuplicateKeyException) {
            val message = clash.message.orEmpty()
            when {
                message.contains(REQUEST_INDEX) || message.contains(REQUEST_RESULT_INDEX) -> {
                    storedRequest(requestId)?.let { return replay(it, leaf, sandbox, role, product, holder, requestId) }
                    sameRequestOrThrow(byRequest(requestId) ?: throw clash, leaf, sandbox, role, holder, requestId)
                }
                message.contains(LEAF_INDEX) -> {
                    storedRequest(requestId)?.let { return replay(it, leaf, sandbox, role, product, holder, requestId) }
                    val outcome =
                        sameOpenClaim(leaf, sandbox, role, holder)?.let { ClaimOutcome.Done(it) }
                            ?: ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED)
                    storeResult(requestId, leaf, sandbox, role, product, holder, outcome)
                }
                else -> throw clash
            }
        }
    }

    private fun storeResult(
        requestId: String,
        leaf: Int,
        sandbox: String,
        role: Role,
        product: String?,
        holder: String,
        outcome: ClaimOutcome,
    ): ClaimOutcome {
        val inserted =
            when (outcome) {
                is ClaimOutcome.Done ->
                    jdbc.update(
                        INSERT_DONE_REQUEST_SQL,
                        requestId,
                        leaf,
                        sandbox,
                        role.wire,
                        product,
                        outcome.claim.key,
                        holder,
                    )
                is ClaimOutcome.Refused ->
                    jdbc.update(
                        INSERT_REFUSED_REQUEST_SQL,
                        requestId,
                        leaf,
                        sandbox,
                        role.wire,
                        product,
                        outcome.refusal.code,
                        holder,
                    )
            }
        if (inserted == 1) return outcome
        val stored = storedRequest(requestId)
            ?: error("Claim request $requestId has no stored result after a repeat raced its store. Retry the open with the same request ID.")
        return replay(stored, leaf, sandbox, role, product, holder, requestId)
    }

    private fun storedRequest(requestId: String): StoredRequest? =
        jdbc.query(
            "SELECT leaf, sandbox, role, product, claim_key, refusal, holder FROM claim_requests WHERE request_id = ?",
            RowMapper { rs, _ ->
                StoredRequest(
                    leaf = rs.getInt("leaf"),
                    sandbox = rs.getString("sandbox"),
                    role = Role.entries.single { it.wire == rs.getString("role") },
                    product = rs.getString("product"),
                    claimKey = rs.getString("claim_key"),
                    refusal = rs.getString("refusal")?.let { code -> ClaimRefusal.entries.single { it.code == code } },
                    holder = rs.getString("holder"),
                )
            },
            requestId,
        ).singleOrNull()

    private fun replay(
        stored: StoredRequest,
        leaf: Int,
        sandbox: String,
        role: Role,
        product: String?,
        holder: String,
        requestId: String,
    ): ClaimOutcome {
        if (stored.holder != holder) {
            throw ClaimRequestIdReused(
                "Request ID $requestId was already stored for another holder. Send a new request ID for a new claim."
            )
        }
        val same = stored.leaf == leaf && stored.sandbox == sandbox && stored.role == role && stored.product == product
        val claimKey = stored.claimKey
        if (claimKey != null) {
            if (!same) {
                throw ClaimRequestIdReused(
                    "Request ID $requestId already opened claim $claimKey for leaf ${stored.leaf}, sandbox ${stored.sandbox}, " +
                        "role ${stored.role.wire} and product ${stored.product}. This open asks for leaf $leaf, sandbox $sandbox, " +
                        "role ${role.wire} and product $product. Send a new request ID for a new open."
                )
            }
            return ClaimOutcome.Done(byKey(claimKey)!!)
        }
        val refusal = stored.refusal ?: error("Claim request $requestId has neither a claim nor a refusal. Read its claim_requests row.")
        if (!same) {
            throw ClaimRequestIdReused(
                "Request ID $requestId already asked for leaf ${stored.leaf}, sandbox ${stored.sandbox}, " +
                    "role ${stored.role.wire} and product ${stored.product}, and was refused as ${refusal.code}. " +
                    "This open asks for leaf $leaf, sandbox $sandbox, role ${role.wire} and product $product. " +
                    "Send a new request ID for a new open."
            )
        }
        return ClaimOutcome.Refused(refusal)
    }

    private fun sameRequestOrThrow(
        stored: Claim,
        leaf: Int,
        sandbox: String,
        role: Role,
        holder: String,
        requestId: String,
    ): ClaimOutcome.Done {
        if (stored.leaf != leaf || stored.sandbox != sandbox || stored.role != role || stored.holder != holder) {
            throw ClaimRequestIdReused(
                "Request ID $requestId already opened claim ${stored.key} for leaf ${stored.leaf}, sandbox ${stored.sandbox} " +
                    "and role ${stored.role.wire}. This open asks for leaf $leaf, sandbox $sandbox and role ${role.wire}. " +
                    "Send a new request ID for a new open."
            )
        }
        return ClaimOutcome.Done(stored)
    }

    private fun sameOpenClaim(leaf: Int, sandbox: String, role: Role, holder: String): Claim? =
        list(ClaimFilter(open = true, leaf = leaf))
            .singleOrNull { it.sandbox == sandbox && it.role == role && it.holder == holder }

    fun recordLeafAlreadyClaimed(
        leaf: Int,
        sandbox: String,
        role: Role,
        requestId: String,
        holder: String,
        product: String? = null,
        refusal: ClaimRefusal = ClaimRefusal.LEAF_ALREADY_CLAIMED,
    ): ClaimOutcome {
        requireFlagOn()
        require(requestId.isNotBlank()) {
            "The request ID is blank. Send the same request ID on every retry of one open, and a new one for each new open."
        }
        require(requestId.length <= MAX_REQUEST_ID_LENGTH) {
            "The request ID is longer than $MAX_REQUEST_ID_LENGTH characters. Send a shorter request ID for this open."
        }
        storedRequest(requestId)?.let { return replay(it, leaf, sandbox, role, product, holder, requestId) }
        return storeResult(
            requestId,
            leaf,
            sandbox,
            role,
            product,
            holder,
            ClaimOutcome.Refused(refusal),
        )
    }

    fun storedOutcome(
        requestId: String,
        leaf: Int,
        sandbox: String,
        role: Role,
        holder: String,
    ): ClaimOutcome? {
        requireFlagOn()
        val stored = storedRequest(requestId) ?: return null
        return replay(stored, leaf, sandbox, role, null, holder, requestId)
    }

    fun storedOutcome(
        requestId: String,
        leaf: Int,
        role: Role,
        holder: String,
        product: String? = null,
    ): ClaimOutcome? {
        requireFlagOn()
        val stored = storedRequest(requestId) ?: return null
        if (stored.holder != holder) {
            throw ClaimRequestIdReused(
                "Request ID $requestId was already stored for another holder. Send a new request ID for a new claim."
            )
        }
        if (stored.leaf != leaf || stored.role != role || stored.product != product) {
            throw ClaimRequestIdReused(
                "Request ID $requestId already asked for leaf ${stored.leaf}, role ${stored.role.wire} " +
                    "and product ${stored.product}. This call asks for leaf $leaf, role ${role.wire} " +
                    "and product $product. Send a new request ID for a new claim."
            )
        }
        stored.claimKey?.let { return ClaimOutcome.Done(byKey(it)!!) }
        val refusal =
            stored.refusal
                ?: error("Claim request $requestId has neither a claim nor a refusal. Read its claim_requests row.")
        return ClaimOutcome.Refused(refusal)
    }

    fun storedOutcomeByRequest(
        requestId: String,
        product: String?,
        sandbox: String,
        holder: String,
    ): ClaimOutcome? {
        requireFlagOn()
        val stored = storedRequest(requestId) ?: return null
        if (stored.holder != holder) {
            throw ClaimRequestIdReused(
                "Request ID $requestId was already stored for another holder. Send a new request ID for a new claim."
            )
        }
        if (stored.sandbox != sandbox || stored.role != Role.WORKER || stored.product != product) {
            throw ClaimRequestIdReused(
                "Request ID $requestId already asked for sandbox ${stored.sandbox}, role ${stored.role.wire} " +
                    "and product ${stored.product}. This call asks for sandbox $sandbox, role ${Role.WORKER.wire} " +
                    "and product $product. Send a new request ID for a new claim."
            )
        }
        stored.claimKey?.let { return ClaimOutcome.Done(byKey(it)!!) }
        val refusal =
            stored.refusal
                ?: error("Claim request $requestId has neither a claim nor a refusal. Read its claim_requests row.")
        return ClaimOutcome.Refused(refusal)
    }

    fun byRequest(requestId: String): Claim? {
        requireFlagOn()
        storedRequest(requestId)?.let { stored ->
            return stored.claimKey?.let { byKey(it) }
        }
        return select(" AND o.request_id = ?", requestId).singleOrNull()
    }

    fun end(
        key: String,
        reason: EndReason,
        reasonText: String? = null,
        endedBy: String? = null,
    ): ClaimOutcome {
        requireFlagOn()
        val claim = byKey(key) ?: return ClaimOutcome.Refused(ClaimRefusal.CLAIM_NOT_FOUND)
        if (claim.endedAt != null) return endedWith(claim, reason)
        return try {
            jdbc.update(END_SQL, reason.wire, reasonText, endedBy, key)
            ClaimOutcome.Done(byKey(key)!!)
        } catch (clash: DuplicateKeyException) {
            if (!clash.message.orEmpty().contains(END_INDEX)) throw clash
            endedWith(byKey(key)!!, reason)
        }
    }

    private fun endedWith(ended: Claim, reason: EndReason): ClaimOutcome =
        if (ended.endReason == reason) ClaimOutcome.Done(ended) else ClaimOutcome.Refused(ClaimRefusal.CLAIM_ALREADY_ENDED)

    fun byKey(key: String): Claim? = select(" AND o.claim_key = ?", key).singleOrNull()

    fun productOf(key: String): String? {
        requireFlagOn()
        return jdbc.query(PRODUCT_OF_SQL, RowMapper { rs, _ -> rs.getString("product") }, key).firstOrNull()
    }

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
            holder = rs.getString("holder"),
            reasonText = rs.getString("reason_text"),
            endedBy = rs.getString("ended_by"),
        )

    private data class StoredRequest(
        val leaf: Int,
        val sandbox: String,
        val role: Role,
        val product: String?,
        val claimKey: String?,
        val refusal: ClaimRefusal?,
        val holder: String?,
    )

    private companion object {
        const val CLAIMS_FLAG = "lanes-claims"
        const val LEAF_INDEX = "claims_one_open_claim_per_leaf"
        const val REQUEST_INDEX = "claims_one_open_row_per_request"
        const val REQUEST_RESULT_INDEX = "claim_requests_pkey"
        const val END_INDEX = "claims_one_end_row_per_key"
        const val MAX_REQUEST_ID_LENGTH = 64

        const val NEXT_KEY_SQL = "SELECT 'c-' || nextval('claim_key_seq')"

        const val OPEN_AND_RECORD_SQL =
            """
            WITH opened AS (
                INSERT INTO claims (kind, claim_key, leaf, generation, sandbox, role, request_id, holder)
                SELECT 'open', CAST(? AS text), CAST(? AS integer),
                       (SELECT count(*) FROM claims WHERE kind = 'end' AND leaf = CAST(? AS integer)) + 1,
                       CAST(? AS text), CAST(? AS text), CAST(? AS text), CAST(? AS text)
                RETURNING claim_key
            )
            INSERT INTO claim_requests (request_id, leaf, sandbox, role, product, claim_key, holder)
            SELECT CAST(? AS text), CAST(? AS integer), CAST(? AS text), CAST(? AS text), CAST(? AS text), claim_key, CAST(? AS text)
            FROM opened
            RETURNING claim_key
            """

        const val INSERT_DONE_REQUEST_SQL =
            """
            INSERT INTO claim_requests (request_id, leaf, sandbox, role, product, claim_key, holder)
            VALUES (CAST(? AS text), CAST(? AS integer), CAST(? AS text), CAST(? AS text), CAST(? AS text), CAST(? AS text), CAST(? AS text))
            ON CONFLICT (request_id) DO NOTHING
            """

        const val INSERT_REFUSED_REQUEST_SQL =
            """
            INSERT INTO claim_requests (request_id, leaf, sandbox, role, product, refusal, holder)
            VALUES (CAST(? AS text), CAST(? AS integer), CAST(? AS text), CAST(? AS text), CAST(? AS text), CAST(? AS text), CAST(? AS text))
            ON CONFLICT (request_id) DO NOTHING
            """

        const val END_SQL =
            """
            INSERT INTO claims (kind, claim_key, leaf, reason, reason_text, ended_by)
            SELECT 'end', claim_key, leaf, CAST(? AS text), CAST(? AS text), CAST(? AS text)
            FROM claims WHERE kind = 'open' AND claim_key = ?
            """

        const val PRODUCT_OF_SQL =
            """
            SELECT r.product
            FROM claims o
            JOIN claim_requests r ON r.request_id = o.request_id
            WHERE o.kind = 'open' AND o.claim_key = ?
            """

        const val SELECT_SQL =
            """
            SELECT o.claim_key, o.leaf, o.sandbox, o.role, o.holder,
                   o.recorded_at AS started_at, e.recorded_at AS ended_at, e.reason AS end_reason,
                   e.reason_text AS reason_text, e.ended_by AS ended_by
            FROM claims o
            LEFT JOIN claims e ON e.kind = 'end' AND e.claim_key = o.claim_key
            WHERE o.kind = 'open'
            """
    }
}
