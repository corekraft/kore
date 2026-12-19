package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiException
import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import dev.kore.flagger.api.require
import dev.kore.flagger.changes.ChangeLog
import dev.kore.flagger.changes.ChangeRow
import dev.kore.flagger.changes.PlacedHold
import dev.kore.flagger.evaluation.Evaluator
import dev.kore.flagger.evaluation.MAX_PERCENTAGE
import dev.kore.flagger.evaluation.Subjects
import dev.kore.flagger.evaluation.percentageOf
import dev.kore.flagger.holds.APP_HOLD_FLAG
import dev.kore.flagger.holds.HoldAllRow
import dev.kore.flagger.holds.HoldGate
import dev.kore.flagger.holds.HoldCeiling
import dev.kore.flagger.holds.HoldRule
import dev.kore.flagger.holds.judgeCeiling
import dev.kore.flagger.holds.judgeRestoreHold
import dev.kore.flagger.holds.pausedSeconds
import dev.kore.flagger.rollout.StageRecord
import dev.kore.flagger.rollout.StageRecordStore
import dev.kore.flagger.rollout.StoredStageRecord
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.Duration
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException
import java.util.HexFormat

data class Outcome(val status: HttpStatus, val body: String, val replayed: Boolean = false)

private data class RestoreAllowance(val hold: HoldAllRow, val ceiling: HoldCeiling)

@Service
class FlagService(
    private val store: FlagStore,
    private val log: ChangeLog,
    private val transactions: TransactionTemplate,
    private val json: JsonMapper,
    private val clock: Clock,
    private val subjects: Subjects,
    private val holds: HoldGate,
    private val stageRecords: StageRecordStore,
    @Value("\${flag-service.environment}") private val environment: String,
) {
    fun declare(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val source = body.path("source").let { if (it.isMissingNode) "file" else text(body, "source") }
        if (source != "file" && source != "service") {
            throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"source\" must be \"file\" or \"service\".", detail = mapOf("source" to source))
        }
        val maximum = if (body.has("max_percentage")) percentageOf(body, "max_percentage", MAX_PERCENTAGE) else MAX_PERCENTAGE
        val state =
            FlagState(
                app, flag, text(body, "kind"), source, text(body, "owner"), text(body, "safety_pattern"),
                date(body, "expires_on"), text(body, "digest"), 0, 1, null, maximum,
            )
        if (state.kind != "staged" && state.kind != Evaluator.BOOLEAN_KIND) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "The field \"kind\" must be \"staged\" or \"boolean\". Send staged for a flag with an audience and stages 1 to 4, or boolean for a flag that is on or off for all users.",
                detail = mapOf("kind" to state.kind),
            )
        }
        return write(app, key, requestHash) { now ->
            holds.requireHoldAllClear()
            if (store.find(app, flag) != null) {
                throw ApiException(
                    HttpStatus.CONFLICT, "FLAG_EXISTS",
                    "The flag $app/$flag is already declared. Read it with GET, and change its stage with advance or return.",
                    detail = mapOf("app" to app, "flag" to flag),
                )
            }
            store.insert(state.copy(stageClockStartsAt = now.plusSeconds(READ_LAG_SECONDS)), now)
            val response = json.writeValueAsString(state.view())
            Written(
                Outcome(HttpStatus.CREATED, response),
                ChangeRow(
                    app, flag, "declare", now, caller, reason, null, null, null, 0, 1,
                    key, requestHash, 201, response,
                ),
            )
        }
    }


    fun read(caller: Caller, app: String, flag: String): String {
        caller.require(Role.PLATFORM_AGENT, Role.LANE_AGENT, Role.OPERATOR, Role.READER)
        return json.writeValueAsString(readView(existing(app, flag)))
    }

    fun list(caller: Caller, app: String): String {
        caller.require(Role.PLATFORM_AGENT, Role.LANE_AGENT, Role.OPERATOR, Role.READER)
        return json.writeValueAsString(linkedMapOf("app" to app, "flags" to store.list(app).map { readView(it) }))
    }

    fun history(caller: Caller, app: String, flag: String): String {
        caller.require(Role.PLATFORM_AGENT, Role.LANE_AGENT, Role.OPERATOR, Role.READER)
        existing(app, flag)
        val rows =
            log.historyOf(app, flag).map { row ->
                linkedMapOf(
                    "change_id" to row.changeId,
                    "kind" to row.kind,
                    "at" to row.at.toInstant().toString(),
                    "actor" to row.actor,
                    "role" to row.role,
                    "reason" to row.reason,
                    "proof" to row.proofJson?.let { json.readTree(it) },
                    "from_stage" to row.fromStage,
                    "to_stage" to row.toStage,
                )
            }
        return json.writeValueAsString(rows)
    }

    fun placeHold(caller: Caller, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT, Role.LANE_AGENT, Role.OPERATOR)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val lane = laneOf(body)
        val app = text(body, "app")
        val flag = if (body.path("flag").isMissingNode) null else text(body, "flag")
        if (flag == APP_HOLD_FLAG) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "The field \"flag\" names a flag. Leave the field out to hold the whole app.",
                detail = mapOf("flag" to flag),
            )
        }
        val scope = flag ?: APP_HOLD_FLAG
        return write(app, key, requestHash, changeIdInAnswer = true) { now ->
            val revision = if (flag == null) 0L else existing(app, flag).revision
            val response = json.writeValueAsString(
                linkedMapOf(
                    "app" to app, "flag" to scope, "placed_by" to caller.actor, "role" to caller.role.label,
                    "reason" to reason, "placed_at" to now.toInstant().toString(),
                ).apply { if (lane != null) put("lane", lane) },
            )
            Written(
                Outcome(HttpStatus.CREATED, response),
                ChangeRow(app, scope, "hold", now, caller, reason, null, null, null, null, revision, key, requestHash, 201, response, lane),
            )
        }
    }

    fun releaseHold(caller: Caller, holdId: Long, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT, Role.LANE_AGENT, Role.OPERATOR)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val found = log.holdById(holdId) ?: throw holdNotFound(holdId)
        return write(found.app, key, requestHash) { now ->
            val hold = log.holdById(holdId)?.takeUnless { it.released } ?: throw holdNotFound(holdId)
            val placedBy = Role.entries.first { it.label == hold.role }
            if (!HoldRule.mayRelease(caller.role, placedBy)) {
                throw ApiException(
                    HttpStatus.FORBIDDEN, "ROLE_REFUSED",
                    "The role ${caller.role.label} may not release hold $holdId, which the role ${hold.role} placed. A platform-agent releases a hold that an agent placed, a lane-agent releases a hold that a lane-agent placed, and an operator releases any hold.",
                    detail = mapOf("role" to caller.role.label, "placed_by_role" to hold.role),
                )
            }
            val revision = if (hold.flag == APP_HOLD_FLAG) 0L else existing(hold.app, hold.flag).revision
            val proof = json.writeValueAsString(linkedMapOf("hold_id" to holdId))
            val response = json.writeValueAsString(
                linkedMapOf(
                    "hold_id" to holdId, "app" to hold.app, "flag" to hold.flag, "released_by" to caller.actor,
                    "role" to caller.role.label, "reason" to reason, "released_at" to now.toInstant().toString(),
                ),
            )
            Written(
                Outcome(HttpStatus.OK, response),
                ChangeRow(hold.app, hold.flag, "release", now, caller, reason, proof, null, null, null, revision, key, requestHash, 200, response),
            )
        }
    }

    private fun refuseHeld(code: String, scope: String, hold: PlacedHold): Nothing =
        throw ApiException(
            HttpStatus.CONFLICT, code,
            "The $scope is on hold, placed by the role ${hold.role}. Ask that role to release hold ${hold.id}, or send DELETE /api/v1/holds/${hold.id} with a role that may release it. A return still works.",
            detail = mapOf("hold_id" to hold.id, "placed_by_role" to hold.role),
        )

    private fun holdNotFound(holdId: Long) =
        ApiException(
            HttpStatus.NOT_FOUND, "HOLD_NOT_FOUND",
            "No standing hold has the id $holdId. It is unknown or already released. Send the change_id that the hold call returned.",
            detail = mapOf("hold_id" to holdId),
        )

    fun nameAudience(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        if (body.has("percentage")) return namePercentage(caller, app, flag, body, key, requestHash)
        if (body.has("group")) {
            if (body.has("user")) {
                throw ApiException(
                    HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                    "Send either the field \"user\" or the field \"group\", not both. A group takes the field \"members\".",
                )
            }
            return nameGroup(caller, app, flag, body, key, requestHash)
        }
        val user = text(body, "user").takeIf { it.isNotBlank() } ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the text field \"user\".")
        val endsAt = instant(body, "ends_at")
        val testUser = testUserOf(body)
        val reason = reason(body)
        val baseRevision = revision(body)
        val subjectRef = subjects.ref(user)
        val outcome =
            write(app, key, requestHash, changeIdInAnswer = true) { now ->
                val state = existing(app, flag, forUpdate = true)
                requireServing(state)
                requireNoBooleanAudience(state, "user")
                requireRevision(state, baseRevision)
                holds.requireHoldAllClear()
                if (testUser && environment !in TEST_USER_ENVIRONMENTS) {
                    throw ApiException(
                        HttpStatus.UNPROCESSABLE_ENTITY, "TEST_USER_IN_PROD",
                        "Production takes no test user, and the environment \"$environment\" is not local or kore-nonprod. Send the entry without the field \"is_test_user\".",
                        detail = mapOf("environment" to environment),
                    )
                }
                val limit = now.plusDays(MAX_AUDIENCE_DAYS)
                if (!endsAt.isAfter(now) || endsAt.isAfter(limit)) {
                    throw ApiException(
                        HttpStatus.UNPROCESSABLE_ENTITY, "AUDIENCE_END_INVALID",
                        "The end time of an audience must lie after now and at most $MAX_AUDIENCE_DAYS days away.",
                        detail = mapOf("ends_at" to endsAt.toString()),
                    )
                }
                if (testUser && endsAt.isAfter(now.plusMinutes(MAX_TEST_USER_MINUTES))) {
                    throw ApiException(
                        HttpStatus.UNPROCESSABLE_ENTITY, "TEST_USER_END_TOO_LONG",
                        "The end time of a test user must lie at most $MAX_TEST_USER_MINUTES minutes away. Send an earlier ends_at, then send the call again.",
                        detail = mapOf("ends_at" to endsAt.toString(), "limit_minutes" to MAX_TEST_USER_MINUTES),
                    )
                }
                store.replaceAudience(app, flag, subjectRef, endsAt, testUser, caller.actor, now)
                store.setRevision(app, flag, state.revision + 1)
                val response = json.writeValueAsString(readView(existing(app, flag)) + ("audience_count" to 1))
                Written(
                    Outcome(HttpStatus.OK, response),
                    ChangeRow(app, flag, "audience", now, caller, reason, null, 1, state.stage, state.stage, state.revision + 1, key, requestHash, 200, response),
                )
            }
        return outcome.copy(body = withSubjectRef(outcome.body, subjectRef))
    }

    private fun nameGroup(caller: Caller, app: String, flag: String, body: JsonNode, key: String, requestHash: String): Outcome {
        val group = text(body, "group").takeIf { it.isNotBlank() }
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the text field \"group\".")
        val members = groupMembers(body)
        val reason = reason(body)
        val baseRevision = revision(body)
        return write(app, key, requestHash, changeIdInAnswer = true) { now ->
            val state = existing(app, flag, forUpdate = true)
            requireServing(state)
            requireNoBooleanAudience(state, "group")
            requireRevision(state, baseRevision)
            holds.requireHoldAllClear()
            if (members.isEmpty()) {
                throw ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY, "AUDIENCE_INCOMPLETE",
                    "A group needs at least one member. Send the field \"members\" with one object holding \"user\" and \"ends_at\", then send the call again.",
                )
            }
            members.forEach { requireEndWithin(it.endsAt, now) }
            val refs = members.map { GroupMember(subjects.ref(it.user), it.endsAt) }
            refuseRepeatedMember(refs)
            store.replaceGroup(app, flag, group, refs, caller.actor, now)
            store.setRevision(app, flag, state.revision + 1)
            val response = json.writeValueAsString(readView(existing(app, flag)) + ("audience_count" to members.size))
            Written(
                Outcome(HttpStatus.OK, response),
                ChangeRow(app, flag, "audience", now, caller, reason, null, members.size, state.stage, state.stage, state.revision + 1, key, requestHash, 200, response),
            )
        }
    }

    private fun namePercentage(caller: Caller, app: String, flag: String, body: JsonNode, key: String, requestHash: String): Outcome {
        if (body.has("user") || body.has("group")) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "Send either the field \"percentage\", or the field \"user\" or \"group\", not both. A percentage takes no user.",
            )
        }
        val reason = reason(body)
        val baseRevision = revision(body)
        return write(app, key, requestHash, changeIdInAnswer = true) { now ->
            val state = existing(app, flag, forUpdate = true)
            requireServing(state)
            requireNoBooleanAudience(state, "percentage")
            requireRevision(state, baseRevision)
            holds.requireHoldAllClear()
            val percentage = percentageOf(body, "percentage", state.maxPercentage)
            store.setPercentage(app, flag, percentage)
            store.setRevision(app, flag, state.revision + 1)
            val response = json.writeValueAsString(readView(existing(app, flag)) + ("percentage" to percentage))
            Written(
                Outcome(HttpStatus.OK, response),
                ChangeRow(app, flag, "audience", now, caller, reason, null, null, state.stage, state.stage, state.revision + 1, key, requestHash, 200, response),
            )
        }
    }

    private class GroupMemberInput(val user: String, val endsAt: OffsetDateTime)

    private fun groupMembers(body: JsonNode): List<GroupMemberInput> {
        val members = body.path("members")
        if (members.isMissingNode || members.isNull) return emptyList()
        if (!members.isArray) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "The field \"members\" must be a list of objects, each with the text field \"user\" and the time field \"ends_at\".",
            )
        }
        val parsed = mutableListOf<GroupMemberInput>()
        for (member in members) {
            val user = text(member, "user").takeIf { it.isNotBlank() }
                ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "Each member needs the text field \"user\".")
            parsed.add(GroupMemberInput(user, instant(member, "ends_at")))
        }
        return parsed
    }

    private fun refuseRepeatedMember(members: List<GroupMember>) {
        val seen = HashSet<String>()
        for (member in members) {
            val ref = HexFormat.of().formatHex(member.subjectRef)
            if (!seen.add(ref)) {
                throw ApiException(
                    HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                    "The member with subject_ref starting \"${ref.take(12)}\" is named twice. A group takes each user once. Send each user once in the field \"members\", then send the call again.",
                )
            }
        }
    }

    private fun testUserOf(body: JsonNode): Boolean {
        val node = body.path("is_test_user")
        if (node.isMissingNode) return false
        if (!node.isBoolean) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "The field \"is_test_user\" must be true or false. Send true for a test user, or leave the field out.",
                detail = mapOf("is_test_user" to node.toString()),
            )
        }
        return node.booleanValue()
    }

    private fun requireEndWithin(endsAt: OffsetDateTime, now: OffsetDateTime) {
        if (!endsAt.isAfter(now) || endsAt.isAfter(now.plusDays(MAX_AUDIENCE_DAYS))) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "AUDIENCE_END_INVALID",
                "The end time of an audience must lie after now and at most $MAX_AUDIENCE_DAYS days away.",
                detail = mapOf("ends_at" to endsAt.toString()),
            )
        }
    }

    private fun withSubjectRef(body: String, subjectRef: ByteArray): String =
        json.writeValueAsString((json.readTree(body) as ObjectNode).put("subject_ref", HexFormat.of().formatHex(subjectRef)))

    fun advance(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val baseRevision = revision(body)
        val toStage = body.path("to_stage").takeIf { it.isNumber }?.asInt()
        return write(app, key, requestHash, changeIdInAnswer = true) { now ->
            val state = existing(app, flag, forUpdate = true)
            requireServing(state)
            requireRevision(state, baseRevision)
            if (!state.expiresOn.isAfter(now.toLocalDate())) {
                throw ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "FLAG_EXPIRED", "The flag expired on ${state.expiresOn}. Declare a new expiry before the next stage.", detail = mapOf("expires_on" to state.expiresOn.toString()))
            }
            val booleanDone = state.kind == Evaluator.BOOLEAN_KIND && state.stage >= Evaluator.BOOLEAN_ON_STAGE
            if (booleanDone || (toStage != null && toStage != state.stage + 1)) {
                refuseNotNext(state, toStage)
            }
            requireNoStandingHold(app, flag)
            val record = stageRecords.latest(app, flag, state.stage, state.digest)
                ?: refuseNoConfirmedRecord(app, flag, state, "no_record")
            if (record.verdict != "confirmed") {
                refuseNoConfirmedRecord(app, flag, state, "verdict_not_confirmed", record.verdict)
            }
            if (record.source != "live-run" && record.source != "owner-waiver") {
                throw ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY, "SOURCE_REFUSED",
                    "The stage record ${record.id} has the source \"${record.source}\". Stage 1 accepts live-run or owner-waiver.",
                    detail = mapOf("source" to record.source),
                )
            }
            requireStageRun(state, now)
            requireStageNotTooLong(state, now)
            val audience = if (state.kind == Evaluator.BOOLEAN_KIND) null else requireAudienceFor(state, now)
            val clockStart = now.plusSeconds(READ_LAG_SECONDS)
            store.setStage(app, flag, state.stage + 1, clockStart, state.revision + 1)
            val response = json.writeValueAsString(readView(existing(app, flag)))
            Written(
                Outcome(HttpStatus.OK, response),
                ChangeRow(
                    app, flag, "advance", now, caller, reason,
                    json.writeValueAsString(linkedMapOf("source" to record.source, "reference" to record.reference, "digest" to record.digest, "record_id" to record.id)),
                    audience, state.stage,
                    state.stage + 1, state.revision + 1, key, requestHash, 200, response,
                ),
            )
        }
    }

    private fun requireNoStandingHold(app: String, flag: String) {
        requireNoStandingFlagOrAppHold(app, flag)
        holds.requireHoldAllClear()
    }

    private fun requireNoStandingFlagOrAppHold(app: String, flag: String) {
        log.standingHoldOn(app, flag)?.let { refuseHeld("HOLD_FLAG", "flag $app/$flag", it) }
        log.standingHoldOn(app, APP_HOLD_FLAG)?.let { refuseHeld("HOLD_APP", "app $app", it) }
    }

    fun returnTo(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT, Role.LANE_AGENT, Role.OPERATOR)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val baseRevision = revision(body)
        val toStage = body.path("to_stage").takeIf { it.isIntegralNumber }?.asInt()
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the whole number \"to_stage\".")
        val recordId = stageRecordIdOf(body)
        return write(app, key, requestHash, changeIdInAnswer = true) { now ->
            val state = existing(app, flag, forUpdate = true)
            requireRevision(state, baseRevision)
            val proof = recordId?.let { proofNamingRecord(app, flag, it) }
            if (toStage >= state.stage || toStage < 0) {
                throw ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY, "RETURN_NOT_BACK",
                    "A return goes to a stage below the current stage ${state.stage}. The call asked for stage $toStage.",
                    detail = mapOf("stage" to state.stage, "to_stage" to toStage),
                )
            }
            store.setStage(app, flag, toStage, null, state.revision + 1)
            val response = json.writeValueAsString(readView(existing(app, flag)))
            Written(
                Outcome(HttpStatus.OK, response),
                ChangeRow(app, flag, "return", now, caller, reason, proof, null, state.stage, toStage, state.revision + 1, key, requestHash, 200, response),
            )
        }
    }

    private fun stageRecordIdOf(body: JsonNode): Long? {
        if (!body.has("stage_record_id")) return null
        val node = body.path("stage_record_id")
        if (!node.isIntegralNumber) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "The field \"stage_record_id\" must be a whole number. Send the id of a stage record, or leave the field out.",
            )
        }
        return node.asLong()
    }

    private fun proofNamingRecord(app: String, flag: String, recordId: Long): String {
        requireStageRecord(app, flag, recordId)
        return json.writeValueAsString(linkedMapOf("stage_record_id" to recordId))
    }

    private fun requireStageRecord(app: String, flag: String, recordId: Long) {
        if (!stageRecords.exists(app, flag, recordId)) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "The field \"stage_record_id\" names no stage record of the flag $app/$flag. Send the id that POST /api/v1/apps/$app/flags/$flag/stage-records returned, or leave the field out.",
                detail = mapOf("stage_record_id" to recordId),
            )
        }
    }

    private fun undoProof(app: String, flag: String, undoneChangeId: Long?, recordId: Long?): String? {
        recordId?.let { requireStageRecord(app, flag, it) }
        val proof = linkedMapOf<String, Any?>()
        undoneChangeId?.let { proof["undone_change_id"] = it }
        recordId?.let { proof["stage_record_id"] = it }
        return if (proof.isEmpty()) null else json.writeValueAsString(proof)
    }

    fun returnNotices(caller: Caller, app: String): String {
        caller.require(Role.PLATFORM_AGENT, Role.LANE_AGENT, Role.OPERATOR, Role.READER)
        val notices =
            stageRecords.openNotices(app).map { notice ->
                linkedMapOf(
                    "flag" to notice.flag,
                    "stage" to notice.stage,
                    "record_id" to notice.recordId,
                    "opened_at" to notice.openedAt.toInstant().toString(),
                    "rule" to notice.rule,
                )
            }
        return json.writeValueAsString(linkedMapOf("app" to app, "notices" to notices))
    }

    fun retry(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT, Role.LANE_AGENT)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val baseRevision = revision(body)
        return write(app, key, requestHash, changeIdInAnswer = true) { now ->
            val state = existing(app, flag, forUpdate = true)
            requireServing(state)
            requireRevision(state, baseRevision)
            requireNoStandingHold(app, flag)
            val record = refutedRecordOf(app, flag, state)
            store.setStage(app, flag, state.stage, now.plusSeconds(READ_LAG_SECONDS), state.revision + 1)
            val response = json.writeValueAsString(readView(existing(app, flag)))
            val proof =
                linkedMapOf(
                    "source" to record.source, "reference" to record.reference, "digest" to record.digest,
                    "record_id" to record.id, "verdict" to record.verdict,
                )
            Written(
                Outcome(HttpStatus.OK, response),
                ChangeRow(
                    app, flag, "retry", now, caller, reason, json.writeValueAsString(proof), null,
                    state.stage, state.stage, state.revision + 1, key, requestHash, 200, response,
                ),
            )
        }
    }

    fun restore(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.LANE_AGENT, Role.OPERATOR)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val baseRevision = revision(body)
        val toStage = body.path("to_stage").takeIf { it.isIntegralNumber }?.asInt()
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the whole number \"to_stage\".")
        return write(app, key, requestHash, changeIdInAnswer = true) { now ->
            val state = existing(app, flag, forUpdate = true)
            requireServing(state)
            requireRevision(state, baseRevision)
            val allowed = requireRestoreAllowed(app, flag, state, toStage, now, undo = false)
            store.setStage(app, flag, toStage, now.plusSeconds(READ_LAG_SECONDS), state.revision + 1)
            val response = json.writeValueAsString(readView(existing(app, flag)))
            val proof = linkedMapOf("hold_since" to "${allowed.hold.since}", "ceiling" to allowed.ceiling.stage, "digest" to allowed.ceiling.digest)
            Written(
                Outcome(HttpStatus.OK, response),
                ChangeRow(
                    app, flag, "restore", now, caller, reason, json.writeValueAsString(proof), null,
                    state.stage, toStage, state.revision + 1, key, requestHash, 200, response,
                ),
            )
        }
    }

    private fun requireRestoreAllowed(app: String, flag: String, state: FlagState, toStage: Int, now: OffsetDateTime, undo: Boolean): RestoreAllowance {
        val hold = judgeRestoreHold(holds.holdAllForRestore(), now)
        requireNoStandingFlagOrAppHold(app, flag)
        val ceiling = judgeCeiling(holds.ceilingOf(hold.since, app, flag), hold.since)
        val call = if (undo) "An undo of a return" else "Restore"
        if (state.digest != ceiling.digest) {
            throw ApiException(
                HttpStatus.CONFLICT, "HOLD_ALL_DIGEST",
                "The flag $app/$flag has the digest ${state.digest}, but its stage ceiling from hold all that began at ${hold.since} has the digest ${ceiling.digest}. $call refuses the call, because the flag changed under hold all. Tell the platform owner that the flag changed under hold all.",
                detail = mapOf("since" to "${hold.since}", "digest" to state.digest, "ceiling_digest" to ceiling.digest),
            )
        }
        if (toStage <= state.stage) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "A restore goes to a stage above the current stage ${state.stage}. The call asked for stage $toStage. Send a to_stage above ${state.stage}.",
                detail = mapOf("stage" to state.stage, "to_stage" to toStage),
            )
        }
        if (toStage > ceiling.stage) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "HOLD_ALL_ABOVE_CEILING",
                if (undo) {
                    "Hold all allows an undo of a return up to stage ${ceiling.stage}, the stage the flag had when hold all began at ${hold.since}. The undo would go to stage $toStage, which is above it. Hold all refuses the undo. Send an advance with POST /api/v1/apps/$app/flags/$flag/advance after hold all ends, because the advance carries the proof."
                } else {
                    "Hold all allows a restore up to stage ${ceiling.stage}, the stage the flag had when hold all began at ${hold.since}. The call asked for stage $toStage. Send a to_stage of ${ceiling.stage} or lower."
                },
                detail = mapOf(
                    "since" to "${hold.since}", "stage" to state.stage, "to_stage" to toStage,
                    "ceiling" to ceiling.stage, "problem" to "stage",
                ),
            )
        }
        requirePercentageWithinCeiling(app, flag, state, toStage, ceiling, hold.since, undo)
        if (stageRecords.hasRecord(app, flag, toStage, state.digest, "refuted")) {
            refuseRestoreRefuted(app, flag, state, toStage, undo)
        }
        if (!stageRecords.hasRecord(app, flag, toStage - 1, state.digest, "confirmed")) {
            refuseRestoreNoRecord(app, flag, state, toStage, undo)
        }
        return RestoreAllowance(hold, ceiling)
    }

    fun undo(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT, Role.LANE_AGENT, Role.OPERATOR)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val baseRevision = revision(body)
        val changeId = body.path("change_id").takeIf { it.isIntegralNumber }?.asLong()
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the whole number \"change_id\". Send the change_id of the change to undo, which the history lists.")
        val recordId = stageRecordIdOf(body)
        return write(app, key, requestHash, changeIdInAnswer = true) { now ->
            val state = existing(app, flag, forUpdate = true)
            requireServing(state)
            requireRevision(state, baseRevision)
            val latest = log.latestChange(app, flag)
            if (latest == null || latest.id != changeId) {
                throw ApiException(
                    HttpStatus.CONFLICT, "UNDO_NOT_LATEST",
                    "The change $changeId is not the latest change of the flag $app/$flag. Undo reverts only the latest change. Read the history with GET /api/v1/apps/$app/flags/$flag/history, then send the change_id of the latest change.",
                    detail = mapOf("change_id" to changeId, "latest_change_id" to latest?.id),
                )
            }
            if (latest.kind == "undo") {
                throw ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY, "UNDO_OF_UNDO",
                    "The latest change of the flag $app/$flag is an undo, and the service refuses an undo of an undo. Read the flag with GET /api/v1/apps/$app/flags/$flag to see its stage.",
                    detail = mapOf("change_id" to changeId, "kind" to latest.kind),
                )
            }
            if (latest.kind == "return") return@write undoReturn(app, flag, state, changeId, recordId, caller, reason, key, requestHash, now)
            if (latest.kind == "audience") return@write undoAudience(app, flag, state, changeId, recordId, caller, reason, key, requestHash, now)
            if (latest.kind == "retry") return@write undoRetry(app, flag, state, changeId, recordId, caller, reason, key, requestHash, now)
            if (latest.kind != "advance") {
                throw ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY, "UNDO_KIND_REFUSED",
                    "The latest change of the flag $app/$flag has the kind ${latest.kind}. Undo reverts only an advance, an audience change or a retry. Read the history with GET /api/v1/apps/$app/flags/$flag/history to see the change.",
                    detail = mapOf("change_id" to changeId, "kind" to latest.kind),
                )
            }
            val fromStage = checkNotNull(latest.fromStage) { "The advance row $changeId holds no from_stage. Check the changes table." }
            if (stageRecords.hasRecord(app, flag, fromStage, state.digest, "refuted")) {
                throw ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY, "UNDO_REFUTED",
                    "The flag $app/$flag has a refuted stage record for stage $fromStage and the digest ${state.digest}. An undo does not go back to a stage that a run refuted. Send a return with POST /api/v1/apps/$app/flags/$flag/return to a stage that no refuted stage record names.",
                    detail = mapOf("stage" to fromStage, "problem" to "refuted_record"),
                )
            }
            val proof = undoProof(app, flag, changeId, recordId)
            store.setStage(app, flag, fromStage, null, state.revision + 1)
            val response = json.writeValueAsString(readView(existing(app, flag)))
            Written(
                Outcome(HttpStatus.OK, response),
                ChangeRow(
                    app, flag, "undo", now, caller, reason, proof, null,
                    state.stage, fromStage, state.revision + 1, key, requestHash, 200, response,
                ),
            )
        }
    }

    private fun undoAudience(
        app: String,
        flag: String,
        state: FlagState,
        changeId: Long,
        recordId: Long?,
        caller: Caller,
        reason: String,
        key: String,
        requestHash: String,
        now: OffsetDateTime,
    ): Written {
        val proof = undoProof(app, flag, null, recordId)
        if (store.endAudienceRows(app, flag, changeId, now) == 0) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "UNDO_KIND_REFUSED",
                "The latest change of the flag $app/$flag is a percentage. A percentage adds no audience row, and the service does not store the old percentage, so it cannot undo it. To lower the share, send the old share with PUT /api/v1/apps/$app/flags/$flag/audience and the field \"percentage\".",
                detail = mapOf("change_id" to changeId, "kind" to "audience"),
            )
        }
        store.setRevision(app, flag, state.revision + 1)
        val response = json.writeValueAsString(readView(existing(app, flag)))
        return Written(
            Outcome(HttpStatus.OK, response),
            ChangeRow(
                app, flag, "undo", now, caller, reason, proof, null,
                state.stage, state.stage, state.revision + 1, key, requestHash, 200, response,
            ),
        )
    }

    private fun undoRetry(
        app: String,
        flag: String,
        state: FlagState,
        changeId: Long,
        recordId: Long?,
        caller: Caller,
        reason: String,
        key: String,
        requestHash: String,
        now: OffsetDateTime,
    ): Written {
        val proof = undoProof(app, flag, changeId, recordId)
        store.setStage(app, flag, state.stage, null, state.revision + 1)
        val response = json.writeValueAsString(readView(existing(app, flag)))
        return Written(
            Outcome(HttpStatus.OK, response),
            ChangeRow(
                app, flag, "undo", now, caller, reason, proof, null,
                state.stage, state.stage, state.revision + 1, key, requestHash, 200, response,
            ),
        )
    }

    private fun undoReturn(
        app: String,
        flag: String,
        state: FlagState,
        changeId: Long,
        recordId: Long?,
        caller: Caller,
        reason: String,
        key: String,
        requestHash: String,
        now: OffsetDateTime,
    ): Written {
        caller.require(Role.LANE_AGENT, Role.OPERATOR)
        if (recordId != null) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "An undo of a return does not take the field \"stage_record_id\", because that undo raises exposure again and closes no notice. Send the undo without the field, or send an advance with POST /api/v1/apps/$app/flags/$flag/advance, or a retry with POST /api/v1/apps/$app/flags/$flag/retry, which carry the proof.",
                detail = mapOf("change_id" to changeId, "kind" to "return", "stage_record_id" to recordId),
            )
        }
        if (holds.holdAllForRestore()?.standing != true) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "UNDO_RAISES_EXPOSURE",
                "The latest change of the flag $app/$flag is a return. An undo of a return raises exposure, so it works only while hold all stands. Outside hold all, send an advance with POST /api/v1/apps/$app/flags/$flag/advance, or a retry with POST /api/v1/apps/$app/flags/$flag/retry, which carry the proof.",
                detail = mapOf("change_id" to changeId, "kind" to "return"),
            )
        }
        val latest = checkNotNull(log.latestChange(app, flag)) { "The flag $app/$flag has no latest change, but the undo of the return $changeId needs it. Check the changes table." }
        val toStage = checkNotNull(latest.fromStage) { "The return row $changeId holds no from_stage. Check the changes table." }
        val allowed = requireRestoreAllowed(app, flag, state, toStage, now, undo = true)
        store.setStage(app, flag, toStage, now.plusSeconds(READ_LAG_SECONDS), state.revision + 1)
        val response = json.writeValueAsString(readView(existing(app, flag)))
        val proof =
            json.writeValueAsString(
                linkedMapOf(
                    "undone_change_id" to changeId, "hold_since" to "${allowed.hold.since}",
                    "ceiling" to allowed.ceiling.stage, "digest" to allowed.ceiling.digest,
                ),
            )
        return Written(
            Outcome(HttpStatus.OK, response),
            ChangeRow(
                app, flag, "undo", now, caller, reason, proof, null,
                state.stage, toStage, state.revision + 1, key, requestHash, 200, response,
            ),
        )
    }

    private fun requirePercentageWithinCeiling(app: String, flag: String, state: FlagState, toStage: Int, ceiling: HoldCeiling, since: OffsetDateTime, undo: Boolean) {
        val percentage = state.percentage
        if (toStage < Evaluator.PERCENTAGE_STAGE || percentage == null) return
        if (ceiling.percentage != null && percentage <= ceiling.percentage) return
        val ceilingText = ceiling.percentage?.let { "the percentage $it" } ?: "no percentage"
        val subject = if (undo) "An undo of a return does not raise" else "Restore does not raise"
        val target = if (undo) "an undo to stage $toStage" else "a restore to stage $toStage"
        throw ApiException(
            HttpStatus.UNPROCESSABLE_ENTITY, "HOLD_ALL_ABOVE_CEILING",
            "The flag $app/$flag has the percentage $percentage. Its stage ceiling from hold all that began at $since holds $ceilingText. $subject the share of users above that ceiling, so $target is refused. Tell the platform owner that the percentage of the flag is above its ceiling under hold all.",
            detail = mapOf(
                "since" to "$since", "stage" to state.stage, "to_stage" to toStage, "ceiling" to ceiling.stage,
                "problem" to "percentage", "percentage" to percentage, "ceiling_percentage" to ceiling.percentage,
            ),
        )
    }

    private fun refuseRestoreRefuted(app: String, flag: String, state: FlagState, toStage: Int, undo: Boolean): Nothing =
        throw ApiException(
            HttpStatus.UNPROCESSABLE_ENTITY, "RESTORE_REFUTED",
            if (undo) {
                "The flag $app/$flag has a refuted stage record for stage $toStage and the digest ${state.digest}. An undo of a return does not go to a stage that a run refuted, even when a confirmed record also stands. Send an advance with POST /api/v1/apps/$app/flags/$flag/advance after hold all ends, because the advance carries the proof."
            } else {
                "The flag $app/$flag has a refuted stage record for stage $toStage and the digest ${state.digest}. A restore does not go to a stage that a run refuted, even when a confirmed record also stands. Send a to_stage that no refuted stage record names."
            },
            detail = mapOf("stage" to toStage, "to_stage" to toStage, "problem" to "refuted_record"),
        )

    private fun refuseRestoreNoRecord(app: String, flag: String, state: FlagState, toStage: Int, undo: Boolean): Nothing {
        val call = if (undo) "An undo of a return to stage $toStage" else "A restore to stage $toStage"
        throw ApiException(
            HttpStatus.UNPROCESSABLE_ENTITY, "NO_CONFIRMED_RECORD",
            "The flag $app/$flag has no confirmed stage record for stage ${toStage - 1} and the digest ${state.digest}. $call needs the record that let the flag reach stage $toStage. Post a confirmed stage record for stage ${toStage - 1} with POST /api/v1/apps/$app/flags/$flag/stage-records, then send the call again.",
            detail = mapOf("stage" to toStage - 1, "to_stage" to toStage, "problem" to "no_confirmed_record"),
        )
    }

    private fun refutedRecordOf(app: String, flag: String, state: FlagState): StoredStageRecord {
        val record =
            stageRecords.latest(app, flag, state.stage, state.digest)
                ?: refuseNotRefuted(app, flag, state, "no_record")
        if (record.verdict != "refuted") {
            refuseNotRefuted(app, flag, state, "verdict_not_refuted", verdict = record.verdict)
        }
        if (log.retryNaming(app, flag, record.id)) {
            refuseNotRefuted(app, flag, state, "already_retried", recordId = record.id)
        }
        return record
    }

    private fun refuseNotRefuted(
        app: String,
        flag: String,
        state: FlagState,
        problem: String,
        verdict: String? = null,
        recordId: Long? = null,
    ): Nothing {
        val message =
            when (problem) {
                "no_record" ->
                    "The flag $app/$flag has no stage record for stage ${state.stage} and the digest ${state.digest} after its last change of the stage. A retry restarts only a refuted stage. Post the refuted stage record with POST /api/v1/apps/$app/flags/$flag/stage-records, then send the call again."
                "verdict_not_refuted" ->
                    "The newest stage record of stage ${state.stage} of the flag $app/$flag has the verdict $verdict, not refuted. A retry restarts only a refuted stage. Post a refuted stage record with POST /api/v1/apps/$app/flags/$flag/stage-records only when the run refuted the stage."
                else ->
                    "The refuted stage record $recordId of stage ${state.stage} of the flag $app/$flag already has a retry. Post a new refuted stage record with POST /api/v1/apps/$app/flags/$flag/stage-records, then send the call again."
            }
        val detail = linkedMapOf<String, Any?>("stage" to state.stage, "problem" to problem)
        verdict?.let { detail["verdict"] = it }
        recordId?.let { detail["record_id"] = it }
        throw ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "RETRY_NOT_REFUTED", message, detail = detail)
    }

    fun import(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val baseRevision = revision(body)
        val stage = importedStage(body)
        return write(app, key, requestHash, changeIdInAnswer = true) { now ->
            val state = existing(app, flag, forUpdate = true)
            requireFileSource(state)
            requireRevision(state, baseRevision)
            requireNoStandingHold(app, flag)
            if (log.hasHistoryOf(app, flag)) {
                throw ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY, "IMPORT_HAS_HISTORY",
                    "The flag $app/$flag has history, so import refuses it. Import copies the present file value into a flag with no history. Read the history with GET /api/v1/apps/$app/flags/$flag/history.",
                    detail = mapOf("app" to app, "flag" to flag),
                )
            }
            store.setStage(app, flag, stage, now.plusSeconds(READ_LAG_SECONDS), state.revision + 1)
            val response = json.writeValueAsString(readView(existing(app, flag)))
            Written(
                Outcome(HttpStatus.OK, response),
                ChangeRow(
                    app, flag, "import", now, caller, reason, null, null, state.stage, stage,
                    state.revision + 1, key, requestHash, 200, response,
                ),
            )
        }
    }

    private fun importedStage(body: JsonNode): Int {
        val node = body.path("stage")
        if (node.isMissingNode) {
            throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the whole number \"stage\". Send 0 for a flag that is off, or 1 for a flag that is on for all users.")
        }
        if (!node.isIntegralNumber || node.asInt() !in 0..1) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "The field \"stage\" must be 0 or 1. Send 0 for a flag that is off, or 1 for a flag that is on for all users.",
                detail = mapOf("stage" to node.toString()),
            )
        }
        return node.asInt()
    }

    private fun requireFileSource(state: FlagState) {
        if (state.source != "file") {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "SOURCE_IS_SERVICE",
                "The flag ${state.app}/${state.flag} says source: service, so the service serves it and import refuses it. Import copies the present file value into a flag declared with source: file.",
                detail = mapOf("source" to state.source),
            )
        }
    }

    fun postStageRecord(caller: Caller, app: String, flag: String, rawBody: String?, idempotencyKey: String?, requestHash: String): Outcome {
        caller.require(Role.PLATFORM_AGENT)
        val key = requireKey(idempotencyKey)
        val body = parse(rawBody)
        val reason = reason(body)
        val record = StageRecord.from(app, flag, body)
        return write(app, key, requestHash) { now ->
            val state = existing(app, flag)
            val id = stageRecords.insert(record, now)
            val response = json.writeValueAsString(record.view(id, now))
            Written(
                Outcome(HttpStatus.CREATED, response),
                ChangeRow(
                    app, flag, "stage-record", now, caller, reason, null, null, null, null,
                    state.revision, key, requestHash, 201, response,
                ),
            )
        }
    }

    private fun refuseNoConfirmedRecord(app: String, flag: String, state: FlagState, problem: String, verdict: String? = null): Nothing {
        val detail = if (verdict == null) mapOf("stage" to state.stage, "problem" to problem) else mapOf("stage" to state.stage, "problem" to problem, "verdict" to verdict)
        throw ApiException(
            HttpStatus.UNPROCESSABLE_ENTITY, "NO_CONFIRMED_RECORD",
            "The flag $app/$flag has no confirmed stage record for stage ${state.stage} and the digest ${state.digest}. Post a confirmed stage record for the current stage with POST /api/v1/apps/$app/flags/$flag/stage-records, then send the call again. A record counts only when you post it after the last change of the stage, so post a new record after a return.",
            detail = detail,
        )
    }

    private fun existing(app: String, flag: String, forUpdate: Boolean = false): FlagState =
        store.find(app, flag, forUpdate)
            ?: throw ApiException(
                HttpStatus.NOT_FOUND, "FLAG_NOT_FOUND",
                "The flag $app/$flag is not declared. Declare it with PUT /api/v1/apps/$app/flags/$flag.",
                detail = mapOf("app" to app, "flag" to flag),
            )

    private fun requireServing(state: FlagState) {
        if (state.source != "service") {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "SOURCE_IS_FILE",
                "The flag ${state.app}/${state.flag} says source: file, so the service holds a copy that does not serve. Change the declaration to source: service in its release first.",
                detail = mapOf("source" to state.source),
            )
        }
    }

    private fun refuseNotNext(state: FlagState, toStage: Int?): Nothing {
        if (state.kind == Evaluator.BOOLEAN_KIND) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "STAGE_NOT_NEXT",
                "The flag ${state.app}/${state.flag} is boolean and has one stage above off. Stage 1 is on for all users, and advance moves it from stage 0 to stage 1 only. Send POST /api/v1/apps/${state.app}/flags/${state.flag}/return with to_stage 0 to turn it off.",
                detail = mapOf("stage" to state.stage, "to_stage" to toStage),
            )
        }
        throw ApiException(
            HttpStatus.UNPROCESSABLE_ENTITY, "STAGE_NOT_NEXT",
            "The flag is at stage ${state.stage}. A call moves it to stage ${state.stage + 1} only. Send to_stage ${state.stage + 1}, or send no to_stage, then send the call again.",
            detail = mapOf("stage" to state.stage, "to_stage" to toStage),
        )
    }

    private fun requireNoBooleanAudience(state: FlagState, audience: String) {
        if (state.kind == Evaluator.BOOLEAN_KIND) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "KIND_NOT_BUILT",
                "The flag ${state.app}/${state.flag} is boolean, which has no $audience audience. A boolean flag has stage 0 (off) and stage 1 (on for all users). Turn it on with POST /api/v1/apps/${state.app}/flags/${state.flag}/advance, or turn it off with POST .../return and to_stage 0.",
                detail = mapOf("kind" to state.kind, "audience" to audience),
            )
        }
    }

    private fun requireStageRun(state: FlagState, now: OffsetDateTime) {
        val startedAt = state.stageClockStartsAt
        if (startedAt == null) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "STAGE_TOO_SHORT",
                "The stage clock of the flag ${state.app}/${state.flag} never started, so the service cannot show that stage ${state.stage} lasted $MIN_STAGE_HOURS hours. Ask the platform owner to start the stage clock of this flag.",
                detail = mapOf("stage" to state.stage, "clock_starts_at" to null),
            )
        }
        val earliest = startedAt.plusHours(MIN_STAGE_HOURS)
        if (now.isBefore(earliest)) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "STAGE_TOO_SHORT",
                "Stage ${state.stage} of the flag ${state.app}/${state.flag} lasts at least $MIN_STAGE_HOURS hours. Its clock started at ${startedAt.toInstant()}, so it may advance at ${earliest.toInstant()}. Send the call again after that time.",
                detail = mapOf(
                    "stage" to state.stage,
                    "clock_starts_at" to startedAt.toInstant().toString(),
                    "earliest_advance_at" to earliest.toInstant().toString(),
                ),
            )
        }
    }

    private fun requireStageNotTooLong(state: FlagState, now: OffsetDateTime) {
        val clockStart = state.stageClockStartsAt ?: return
        val paused = pausedSeconds(store.holdPeriods(clockStart, now), clockStart, now)
        val counted = Duration.between(clockStart, now).seconds - paused
        if (counted >= MAX_STAGE_SECONDS) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "STAGE_TOO_LONG",
                "Stage ${state.stage} of the flag ${state.app}/${state.flag} counted $counted seconds, which is 7 days or more. The flag owner role decides whether to return the flag: send POST /api/v1/apps/${state.app}/flags/${state.flag}/return with a reason.",
                detail = mapOf(
                    "stage" to state.stage,
                    "clock_starts_at" to clockStart.toInstant().toString(),
                    "counted_seconds" to counted,
                    "paused_seconds" to paused,
                    "limit_seconds" to MAX_STAGE_SECONDS,
                ),
            )
        }
    }

    private fun requireAudienceFor(state: FlagState, now: OffsetDateTime): Int? {
        val app = state.app
        val flag = state.flag
        val path = "PUT /api/v1/apps/$app/flags/$flag/audience"
        if (state.stage >= MAX_STAGE) {
            throw ApiException(
                HttpStatus.UNPROCESSABLE_ENTITY, "AUDIENCE_INCOMPLETE",
                "The flag is at stage ${state.stage}, the last stage of this service version. Stage ${state.stage + 1} needs a statistical comparison with the control group, which this service does not run yet. Keep the flag at stage ${state.stage}. Read the flag with GET /api/v1/apps/${state.app}/flags/${state.flag} to see its stage.",
                detail = mapOf("stage" to state.stage, "problem" to "needs_statistical_check"),
            )
        }
        return when (state.stage) {
            0 -> store.liveAudienceCount(app, flag, now).also {
                if (it == 0) {
                    throw ApiException(
                        HttpStatus.UNPROCESSABLE_ENTITY, "AUDIENCE_INCOMPLETE",
                        "Stage 1 needs one named user whose end time has not passed. Name the user with $path, then send the call again.",
                    )
                }
            }
            1 -> store.liveGroupCount(app, flag, now).also {
                if (it == 0) {
                    throw ApiException(
                        HttpStatus.UNPROCESSABLE_ENTITY, "AUDIENCE_INCOMPLETE",
                        "Stage 2 needs a group with one member whose end time has not passed. Name the group with $path, then send the call again.",
                    )
                }
            }
            else -> {
                if (state.percentage == null) {
                    throw ApiException(
                        HttpStatus.UNPROCESSABLE_ENTITY, "AUDIENCE_INCOMPLETE",
                        "Stage 3 needs a percentage. Set it with $path and the field \"percentage\", then send the call again.",
                    )
                }
                null
            }
        }
    }

    private fun requireRevision(state: FlagState, base: Long) {
        if (state.revision != base) {
            throw ApiException(
                HttpStatus.CONFLICT, "REVISION_MISMATCH",
                "The flag is at revision ${state.revision}, not $base. Read the flag and send the call again with its revision.",
                retry = true,
                detail = mapOf("revision" to state.revision, "base_revision" to base),
            )
        }
    }

    fun purgeSubject(caller: Caller, subjectRef: String, rawBody: String?, idempotencyKey: String?): String {
        caller.require(Role.PLATFORM_AGENT)
        requireKey(idempotencyKey)
        reason(parse(rawBody))
        if (!SUBJECT_REF.matches(subjectRef)) {
            throw ApiException(
                HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                "The subject_ref in the path must be 64 lower-case hexadecimal characters. Send the subject_ref that a naming answer returns, not the raw subject.",
            )
        }
        val removed = store.deleteSubject(HexFormat.of().parseHex(subjectRef))
        return json.writeValueAsString(linkedMapOf("subject_ref" to subjectRef.take(12), "removed" to removed))
    }

    private fun readView(state: FlagState): Map<String, Any?> =
        state.view() + mapOf("clock_starts_at" to state.stageClockStartsAt?.toInstant()?.toString(), "read_lag_seconds" to READ_LAG_SECONDS)

    private fun reason(body: JsonNode): String =
        body.path("reason").takeIf { it.isString }?.stringValue()?.takeIf { it.isNotBlank() }
            ?: throw ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "REASON_REQUIRED", "Every change needs a reason. Send the text field \"reason\".")

    private fun laneOf(body: JsonNode): String? {
        if (!body.has("lane")) return null
        val lane = body.path("lane").takeIf { it.isString }?.stringValue()
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"lane\" must be text. Send the lane name as a string, or leave the field out.")
        if (lane.isBlank()) {
            throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"lane\" is empty. Send the lane name, or leave the field out.")
        }
        return lane
    }

    private fun revision(body: JsonNode): Long =
        body.path("base_revision").takeIf { it.isIntegralNumber }?.asLong()
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the whole number \"base_revision\". Read the flag to get its revision.")

    private fun instant(body: JsonNode, field: String): OffsetDateTime =
        try {
            OffsetDateTime.parse(text(body, field))
        } catch (error: DateTimeParseException) {
            throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"$field\" must be a time like 2027-01-31T10:00:00Z.")
        }

    companion object {
        const val READ_LAG_SECONDS = 30L
        const val MAX_AUDIENCE_DAYS = 30L
        const val MAX_TEST_USER_MINUTES = 60L
        val TEST_USER_ENVIRONMENTS = setOf("local", "kore-nonprod")
        private val SUBJECT_REF = Regex("[0-9a-f]{64}")
        const val MIN_STAGE_HOURS = 24L
        const val MAX_STAGE_SECONDS = 604800L
        const val MAX_STAGE = 3
    }

    private class Written(val outcome: Outcome, val change: ChangeRow)

    private fun write(
        app: String,
        key: String,
        requestHash: String,
        changeIdInAnswer: Boolean = false,
        operation: (OffsetDateTime) -> Written,
    ): Outcome =
        transactions.execute {
            log.lock()
            val stored = log.replayOf(app, key)
            if (stored != null) {
                if (stored.requestHash != requestHash) {
                    throw ApiException(
                        HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT",
                        "The Idempotency-Key $key was used with another body. Send a new key for a new request.",
                        detail = mapOf("idempotency_key" to key),
                    )
                }
                Outcome(HttpStatus.valueOf(stored.status), answerOf(stored.body, stored.id, changeIdInAnswer), replayed = true)
            } else {
                val written = operation(OffsetDateTime.now(clock).truncatedTo(java.time.temporal.ChronoUnit.MILLIS))
                val id = log.append(written.change)
                Outcome(written.outcome.status, answerOf(written.outcome.body, id, changeIdInAnswer))
            }
        }!!

    private fun answerOf(body: String, changeId: Long, carriesChangeId: Boolean): String =
        if (!carriesChangeId) body else json.writeValueAsString((json.readTree(body) as ObjectNode).put("change_id", changeId))

    private fun requireKey(value: String?): String =
        value?.takeIf { it.isNotBlank() }
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "IDEMPOTENCY_KEY_REQUIRED", "Send the header Idempotency-Key on a write.")

    private fun parse(body: String?): JsonNode {
        val node =
            try {
                json.readTree(body ?: "")
            } catch (error: Exception) {
                null
            }
        if (node == null || !node.isObject) {
            throw ApiException(HttpStatus.BAD_REQUEST, "BODY_INVALID", "The body is not a JSON object.")
        }
        return node
    }

    private fun text(body: JsonNode, field: String): String =
        body.path(field).takeIf { it.isString }?.stringValue()
            ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the text field \"$field\".")

    private fun date(body: JsonNode, field: String): LocalDate =
        try {
            LocalDate.parse(text(body, field))
        } catch (error: DateTimeParseException) {
            throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"$field\" must be a date like 2027-01-31.")
        }
}
