package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiException
import dev.kore.flagger.flags.FlagService
import dev.kore.flagger.flags.FlagState
import dev.kore.flagger.flags.FlagStore
import org.jdbi.v3.core.Jdbi
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.OffsetDateTime

data class StageRecord(
    val app: String,
    val flag: String,
    val stage: Int,
    val digest: String,
    val verdict: String,
    val source: String,
    val reference: String,
    val treatedUsers: Int,
    val treatedBadUsers: Int,
    val controlUsers: Int,
    val controlBadUsers: Int,
    val evaluationErrors: List<EvaluationError> = emptyList(),
) {
    fun ceiling(percentage: Int? = null): String {
        val recomputed = recomputeHardRuleVerdict(HardRuleInput(treatedUsers, evaluationErrors))
        return when {
            recomputed == HardRuleVerdict.REFUTED -> "refuted"
            treatedUsers == 0 -> "inconclusive"
            sampleRatio(percentage) == SampleRatio.FAILED -> "refuted"
            else -> "confirmed"
        }
    }

    fun hardRule(percentage: Int?): String? =
        when {
            recomputeHardRuleVerdict(HardRuleInput(treatedUsers, evaluationErrors)) == HardRuleVerdict.REFUTED -> "treated_evaluation_error"
            sampleRatio(percentage) == SampleRatio.FAILED -> "sample_ratio"
            else -> null
        }

    private fun sampleRatio(percentage: Int?): SampleRatio = sampleRatioOf(stage, percentage, treatedUsers, controlUsers)

    fun refuseMalformed() {
        require(stage >= 0) {
            "The field \"stage\" must be 0 or more, not $stage. Send the stage number the flag is on."
        }
        require(verdict in VERDICTS) {
            "The field \"verdict\" must be confirmed, refuted or inconclusive, not \"$verdict\". Send one of these three verdicts."
        }
        require(source in SOURCES) {
            "The field \"source\" must be live-run, owner-waiver or platform-window, not \"$source\". Send one of these three sources."
        }
        require(treatedUsers >= 0) {
            "The field \"treated_users\" must be 0 or more, not $treatedUsers. Send the count of users, not a negative number."
        }
        require(treatedBadUsers in 0..treatedUsers) {
            "The field \"treated_bad_users\" must be from 0 to \"treated_users\" at $treatedUsers, not $treatedBadUsers. Send a bad count no larger than its user count."
        }
        require(controlUsers >= 0) {
            "The field \"control_users\" must be 0 or more, not $controlUsers. Send the count of users, not a negative number."
        }
        require(controlBadUsers in 0..controlUsers) {
            "The field \"control_bad_users\" must be from 0 to \"control_users\" at $controlUsers, not $controlBadUsers. Send a bad count no larger than its user count."
        }
    }

    fun refuseAgainst(flag: FlagState) {
        if (stage > FlagService.MAX_STAGE) {
            refuse(
                "STAGE_WRONG",
                "The flag $app/${this.flag} has no stage $stage. This service version records stages 0 to ${FlagService.MAX_STAGE} only. Post the record for one of those stages.",
                mapOf("stage" to stage, "last_stage" to FlagService.MAX_STAGE),
            )
        }
        if (digest != flag.digest) {
            refuse(
                "DIGEST_WRONG",
                "The record digest $digest is not the digest ${flag.digest} of the flag. Post the record with the digest of the flag, which GET returns.",
                mapOf("digest" to digest, "flag_digest" to flag.digest),
            )
        }
        val ceiling = ceiling(flag.percentage)
        if (VERDICT_ORDER.indexOf(verdict) > VERDICT_ORDER.indexOf(ceiling)) {
            val sampleRatio = sampleRatio(flag.percentage)
            val ratioNote =
                if (sampleRatio == SampleRatio.FAILED) {
                    " The sample ratio failed: $treatedUsers of ${treatedUsers + controlUsers} users are treated, which does not match the percentage ${flag.percentage}."
                } else {
                    ""
                }
            refuse(
                "VERDICT_DIFFERS",
                "The verdict $verdict is more favourable than the hard rules allow. The hard rules allow $ceiling at most.$ratioNote Post the verdict $ceiling or a stricter one, with the evaluation_errors and treated_users of the record.",
                mapOf("verdict" to verdict, "ceiling" to ceiling, "sample_ratio" to sampleRatio.wire),
            )
        }
    }

    private fun refuse(reason: String, message: String, detail: Map<String, Any?>): Nothing =
        throw ApiException(
            HttpStatus.UNPROCESSABLE_ENTITY, "STAGE_RECORD_REFUSED", message,
            detail = mapOf("reason" to reason) + detail,
        )

    fun view(id: Long, recordedAt: OffsetDateTime): Map<String, Any?> =
        linkedMapOf(
            "id" to id,
            "app" to app,
            "flag" to flag,
            "stage" to stage,
            "digest" to digest,
            "verdict" to verdict,
            "source" to source,
            "reference" to reference,
            "treated_users" to treatedUsers,
            "treated_bad_users" to treatedBadUsers,
            "control_users" to controlUsers,
            "control_bad_users" to controlBadUsers,
            "recorded_at" to recordedAt.toInstant().toString(),
        )

    companion object {
        val VERDICTS = listOf("confirmed", "refuted", "inconclusive")
        val SOURCES = listOf("live-run", "owner-waiver", "platform-window")
        private val VERDICT_ORDER = listOf("refuted", "inconclusive", "confirmed")

        fun from(app: String, flag: String, body: JsonNode): StageRecord {
            val verdict = text(body, "verdict")
            if (verdict !in VERDICTS) {
                throw ApiException(
                    HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                    "The field \"verdict\" must be confirmed, refuted or inconclusive. Post one of these three verdicts.",
                    detail = mapOf("verdict" to verdict),
                )
            }
            val source = text(body, "source")
            if (source !in SOURCES) {
                throw ApiException(
                    HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                    "The field \"source\" must be live-run, owner-waiver or platform-window. Send one of these three sources.",
                    detail = mapOf("source" to source),
                )
            }
            val reference = text(body, "reference")
            val treatedUsers = count(body, "treated_users")
            val treatedBadUsers = count(body, "treated_bad_users")
            val controlUsers = count(body, "control_users")
            val controlBadUsers = count(body, "control_bad_users")
            refuseMoreBadThanUsers("treated_bad_users", treatedBadUsers, "treated_users", treatedUsers)
            refuseMoreBadThanUsers("control_bad_users", controlBadUsers, "control_users", controlUsers)
            val evaluationErrors = evaluationErrors(body)
            return StageRecord(
                app = app,
                flag = flag,
                stage = count(body, "stage"),
                digest = text(body, "digest"),
                verdict = verdict,
                source = source,
                reference = reference,
                treatedUsers = treatedUsers,
                treatedBadUsers = treatedBadUsers,
                controlUsers = controlUsers,
                controlBadUsers = controlBadUsers,
                evaluationErrors = evaluationErrors,
            )
        }

        private fun evaluationErrors(body: JsonNode): List<EvaluationError> {
            val node = body.path("evaluation_errors")
            if (node.isMissingNode) {
                throw invalidEvaluationErrors("The field \"evaluation_errors\" is required. Send [] when the caller reports no evaluation errors.")
            }
            if (!node.isArray) {
                throw invalidEvaluationErrors("The field \"evaluation_errors\" must be an array of objects with \"group\" and \"kind\". Send [] when the caller reports no evaluation errors.")
            }
            return node.toList().map { element ->
                if (!element.isObject) {
                    throw invalidEvaluationErrors("Each element of \"evaluation_errors\" must be an object with \"group\" and \"kind\". Send each error as {\"group\": \"treated\", \"kind\": \"parse_error\"}.")
                }
                EvaluationError(
                    group = wireValue(element, "group", AudienceGroup.entries, "treated or control"),
                    kind = wireValue(element, "kind", EvaluationErrorKind.entries, "provider_fatal, parse_error or flag_not_found"),
                )
            }
        }

        private fun <T : Enum<T>> wireValue(element: JsonNode, field: String, values: List<T>, allowed: String): T {
            val raw = element.path(field).takeIf { it.isString }?.stringValue()
            return values.firstOrNull { it.name.lowercase() == raw }
                ?: throw invalidEvaluationErrors("The field \"$field\" of each evaluation error must be $allowed. Send one of these values.", mapOf(field to raw))
        }

        private fun invalidEvaluationErrors(message: String, detail: Map<String, Any?> = emptyMap()) =
            ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", message, detail = detail)

        private fun text(body: JsonNode, field: String): String {
            val value =
                body.path(field).takeIf { it.isString }?.stringValue()
                    ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the text field \"$field\".")
            if (value.isBlank()) {
                throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"$field\" must not be blank. Send the text of the $field.")
            }
            return value
        }

        private fun count(body: JsonNode, field: String): Int {
            val node = body.path(field)
            if (!node.isIntegralNumber) {
                throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the whole number \"$field\". Send it as a JSON integer.")
            }
            val value = node.asInt()
            if (value < 0) {
                throw ApiException(
                    HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                    "The field \"$field\" must be 0 or more. Send the count of users, not a negative number.",
                    detail = mapOf(field to value),
                )
            }
            return value
        }

        private fun refuseMoreBadThanUsers(badField: String, bad: Int, usersField: String, users: Int) {
            if (bad > users) {
                throw ApiException(
                    HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                    "The field \"$badField\" is $bad, which is more than \"$usersField\" at $users. A bad count cannot exceed its user count.",
                    detail = mapOf(badField to bad, usersField to users),
                )
            }
        }
    }
}

data class StoredStageRecord(
    val id: Long,
    val source: String,
    val reference: String,
    val digest: String,
    val verdict: String,
)

data class ReturnNotice(val recordId: Long, val flag: String, val stage: Int, val openedAt: OffsetDateTime, val rule: String? = null)

private data class ProofRow(val id: Long, val kind: String, val proof: String)

data class StageChange(val id: Long, val fromStage: Int?, val toStage: Int?)

data class StageRecordChange(val id: Long, val response: JsonNode)

@Component
class StageRecordStore(private val jdbi: Jdbi, private val flags: FlagStore, private val json: JsonMapper) {
    fun latest(app: String, flag: String, stage: Int, digest: String): StoredStageRecord? =
        jdbi.withHandle<StoredStageRecord?, Exception> { handle ->
            val stageChanges =
                handle.createQuery("SELECT id, from_stage, to_stage FROM changes WHERE app = :app AND flag = :flag")
                    .bind("app", app)
                    .bind("flag", flag)
                    .map { rs, _ ->
                        StageChange(
                            rs.getLong("id"),
                            rs.getObject("from_stage", Int::class.javaObjectType),
                            rs.getObject("to_stage", Int::class.javaObjectType),
                        )
                    }
                    .list()
            val stageRecordChanges =
                handle.createQuery("SELECT id, response FROM changes WHERE app = :app AND flag = :flag AND kind = 'stage-record'")
                    .bind("app", app)
                    .bind("flag", flag)
                    .map { rs, _ -> StageRecordChange(rs.getLong("id"), json.readTree(rs.getString("response"))) }
                    .list()
            val records =
                handle.createQuery(
                    """
                    SELECT id, verdict, source, reference, digest
                    FROM stage_records
                    WHERE app = :app AND flag = :flag AND stage = :stage AND digest = :digest
                    ORDER BY id DESC
                    """.trimIndent(),
                )
                    .bind("app", app)
                    .bind("flag", flag)
                    .bind("stage", stage)
                    .bind("digest", digest)
                    .map { rs, _ ->
                        StoredStageRecord(rs.getLong("id"), rs.getString("source"), rs.getString("reference"), rs.getString("digest"), rs.getString("verdict"))
                    }
                    .list()
            val lastMove = lastStageMove(stageChanges)
            val changeIds = changeIdOf(stageRecordChanges)
            records.firstOrNull { record -> changeIds[record.id.toString()]?.let { it > lastMove } == true }
        }

    companion object {
        fun lastStageMove(changes: List<StageChange>): Long =
            changes
                .filter { it.toStage != null && (it.fromStage == null || it.fromStage != it.toStage) }
                .maxOfOrNull { it.id } ?: 0L

        fun changeIdOf(changes: List<StageRecordChange>): Map<String, Long> {
            val ids = mutableMapOf<String, Long>()
            changes.forEach { change ->
                val recordId =
                    change.response.path("id").takeUnless { it.isNull || it.isMissingNode }?.asText() ?: return@forEach
                ids[recordId] = maxOf(change.id, ids[recordId] ?: 0L)
            }
            return ids
        }
    }

    fun exists(app: String, flag: String, recordId: Long): Boolean =
        jdbi.withHandle<Boolean, Exception> { handle ->
            handle.createQuery("SELECT EXISTS (SELECT 1 FROM stage_records WHERE app = :app AND flag = :flag AND id = :id)")
                .bind("app", app)
                .bind("flag", flag)
                .bind("id", recordId)
                .map { rs, _ -> rs.getBoolean(1) }
                .one()
        }

    fun openNotices(app: String): List<ReturnNotice> =
        jdbi.withHandle<List<ReturnNotice>, Exception> { handle ->
            val proofRows =
                handle.createQuery("SELECT id, kind, proof FROM changes WHERE app = :app AND kind IN ('retry', 'return', 'undo') AND proof IS NOT NULL")
                    .bind("app", app)
                    .map { rs, _ -> ProofRow(rs.getLong("id"), rs.getString("kind"), rs.getString("proof")) }
                    .list()
            val undoneChangeIds =
                proofRows.filter { it.kind == "undo" }.mapNotNull { proofField(it.proof, "undone_change_id") }.toSet()
            val closedRecordIds =
                proofRows
                    .filterNot { it.id in undoneChangeIds }
                    .mapNotNull { row -> if (row.kind == "retry") proofField(row.proof, "record_id") else proofField(row.proof, "stage_record_id") }
                    .toSet()
            handle.createQuery(
                """
                SELECT id, flag, stage, recorded_at, rule
                FROM stage_records
                WHERE app = :app AND verdict = 'refuted'
                ORDER BY recorded_at, id
                """.trimIndent(),
            )
                .bind("app", app)
                .map { rs, _ ->
                    ReturnNotice(
                        recordId = rs.getLong("id"),
                        flag = rs.getString("flag"),
                        stage = rs.getInt("stage"),
                        openedAt = rs.getObject("recorded_at", OffsetDateTime::class.java),
                        rule = rs.getString("rule"),
                    )
                }
                .list()
                .filterNot { it.recordId in closedRecordIds }
        }

    private fun proofField(proof: String, field: String): Long? =
        json.readTree(proof).path(field).takeUnless { it.isNull || it.isMissingNode }?.asLong()

    fun hasRecord(app: String, flag: String, stage: Int, digest: String, verdict: String): Boolean =
        jdbi.withHandle<Boolean, Exception> { handle ->
            handle.createQuery(
                "SELECT EXISTS (SELECT 1 FROM stage_records WHERE app = :app AND flag = :flag " +
                    "AND stage = :stage AND digest = :digest AND verdict = :verdict)",
            )
                .bind("app", app)
                .bind("flag", flag)
                .bind("stage", stage)
                .bind("digest", digest)
                .bind("verdict", verdict)
                .map { rs, _ -> rs.getBoolean(1) }
                .one()
        }

    fun insert(record: StageRecord, recordedAt: OffsetDateTime): Long {
        record.refuseMalformed()
        val flag =
            flags.find(record.app, record.flag)
                ?: throw ApiException(
                    HttpStatus.NOT_FOUND, "FLAG_NOT_FOUND",
                    "The flag ${record.app}/${record.flag} is not declared. Declare it with PUT /api/v1/apps/${record.app}/flags/${record.flag}.",
                    detail = mapOf("app" to record.app, "flag" to record.flag),
                )
        record.refuseAgainst(flag)
        return jdbi.withHandle<Long, Exception> { handle ->
            handle.createQuery(
                """
                INSERT INTO stage_records (app, flag, stage, digest, verdict, source, reference, treated_users, treated_bad_users, control_users, control_bad_users, recorded_at, rule)
                VALUES (:app, :flag, :stage, :digest, :verdict, :source, :reference, :treatedUsers, :treatedBadUsers, :controlUsers, :controlBadUsers, :recordedAt, :rule)
                RETURNING id
                """.trimIndent(),
            )
                .bind("app", record.app)
                .bind("flag", record.flag)
                .bind("stage", record.stage)
                .bind("digest", record.digest)
                .bind("verdict", record.verdict)
                .bind("source", record.source)
                .bind("reference", record.reference)
                .bind("treatedUsers", record.treatedUsers)
                .bind("treatedBadUsers", record.treatedBadUsers)
                .bind("controlUsers", record.controlUsers)
                .bind("controlBadUsers", record.controlBadUsers)
                .bind("recordedAt", recordedAt)
                .bind("rule", record.hardRule(flag.percentage))
                .mapTo(Long::class.javaObjectType)
                .one()
        }
    }
}
