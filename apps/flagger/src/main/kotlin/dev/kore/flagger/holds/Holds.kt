package dev.kore.flagger.holds

import dev.kore.flagger.api.ApiException
import dev.kore.flagger.api.Role
import org.jdbi.v3.core.Jdbi
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.time.Duration
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit

const val APP_HOLD_FLAG = "*"

const val HOLD_ALL_SCOPE = "all"

object HoldInvariants {
    fun requireScope(scope: String) {
        check(scope == HOLD_ALL_SCOPE) {
            "The hold scope is \"$scope\", but only \"$HOLD_ALL_SCOPE\" is known. Store the hold under the scope \"$HOLD_ALL_SCOPE\"."
        }
    }

    fun requireCeiling(ceiling: Int) {
        check(ceiling >= 0) {
            "The stage ceiling is $ceiling, but it must be 0 or more. Check the stage of the last change before the hold began."
        }
    }

    fun periodEnd(since: OffsetDateTime, checkedAt: OffsetDateTime): OffsetDateTime = maxOf(checkedAt, since)
}

object HoldRule {
    fun mayRelease(releaser: Role, placedBy: Role): Boolean =
        when (releaser) {
            Role.PLATFORM_AGENT -> placedBy == Role.PLATFORM_AGENT || placedBy == Role.LANE_AGENT
            Role.LANE_AGENT -> placedBy == Role.LANE_AGENT
            Role.OPERATOR -> true
            Role.APP, Role.HOLD_MIRROR, Role.READER -> false
        }
}

data class HoldAllCall(val standing: Boolean, val since: OffsetDateTime, val reason: String)

data class HoldAllRow(val standing: Boolean, val since: OffsetDateTime, val reason: String, val checkedAt: OffsetDateTime)

fun parseHoldAll(body: String?, json: JsonMapper): HoldAllCall {
    val node = try {
        json.readTree(body ?: "")
    } catch (error: Exception) {
        throw ApiException(HttpStatus.BAD_REQUEST, "BODY_INVALID", "The body must be a JSON object with the fields standing, since and reason.")
    }
    if (!node.path("standing").isBoolean) {
        throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the true or false field \"standing\".")
    }
    return HoldAllCall(
        standing = node.path("standing").booleanValue(),
        since = startOfComment(node),
        reason = reasonOf(node),
    )
}

private fun startOfComment(node: JsonNode): OffsetDateTime {
    val text = node.path("since").takeIf { it.isString }?.stringValue()
        ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the time field \"since\", the start time of the hold comment, such as 2026-12-17T10:00:00Z.")
    return try {
        OffsetDateTime.parse(text)
    } catch (error: DateTimeParseException) {
        throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"since\" must be an ISO 8601 time with an offset, such as 2026-12-17T10:00:00Z.")
    }
}

private fun reasonOf(node: JsonNode): String =
    node.path("reason").takeIf { it.isString }?.stringValue()?.trim()?.takeIf { it.isNotEmpty() }
        ?: throw ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "REASON_REQUIRED", "Every write needs a reason. Send the text field \"reason\" with the link of the hold comment.")

data class FlagState(val app: String, val flag: String, val digest: String, val percentage: Int?)

data class ChangeStep(val app: String, val flag: String, val id: Long, val at: OffsetDateTime, val toStage: Int?)

val HALF_A_MICROSECOND: Duration = Duration.ofNanos(500)

fun roundedToMicros(time: OffsetDateTime): OffsetDateTime = time.plus(HALF_A_MICROSECOND).truncatedTo(ChronoUnit.MICROS)

fun newerChange(rows: List<ChangeStep>, since: OffsetDateTime): Boolean = rows.any { it.at.isAfter(since) }

fun ceilingBefore(rows: List<ChangeStep>, since: OffsetDateTime): Int =
    rows
        .filter { !it.at.isAfter(since) && it.toStage != null }
        .maxWithOrNull(compareBy<ChangeStep>({ it.at }, { it.id }))
        ?.toStage
        ?: 0

@Component
class HoldAll(
    private val jdbi: Jdbi,
    private val clock: Clock,
    private val transactions: TransactionTemplate,
) {
    fun accept(call: HoldAllCall): HoldAllRow {
        val checkedAt = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)
        return transactions.execute {
            val stored = jdbi.withHandle<HoldAllRow?, Exception> { handle ->
                handle.createQuery("SELECT standing, since, source_url FROM holds WHERE scope = 'all' FOR UPDATE")
                    .map { rs, _ ->
                        HoldAllRow(
                            rs.getBoolean("standing"),
                            rs.getObject("since", OffsetDateTime::class.java),
                            rs.getString("source_url"),
                            checkedAt,
                        )
                    }
                    .findOne().orElse(null)
            }
            if (stored != null && stored.standing && call.standing) {
                jdbi.withHandle<Unit, Exception> { handle ->
                    handle.createUpdate("UPDATE holds SET checked_at = :checkedAt WHERE scope = 'all'")
                        .bind("checkedAt", checkedAt)
                        .execute()
                }
                return@execute stored
            }
            HoldInvariants.requireScope(HOLD_ALL_SCOPE)
            jdbi.withHandle<Unit, Exception> { handle ->
                handle.createUpdate(
                    """
                    INSERT INTO holds (scope, standing, since, source_url, checked_at)
                    VALUES (:scope, :standing, :since, :reason, :checkedAt)
                    ON CONFLICT (scope) DO UPDATE SET
                        standing = EXCLUDED.standing,
                        since = EXCLUDED.since,
                        source_url = EXCLUDED.source_url,
                        checked_at = EXCLUDED.checked_at
                    """.trimIndent(),
                )
                    .bind("scope", HOLD_ALL_SCOPE)
                    .bind("standing", call.standing)
                    .bind("since", call.since)
                    .bind("reason", call.reason)
                    .bind("checkedAt", checkedAt)
                    .execute()
            }
            if (call.standing) {
                writeCeilings(call.since)
                openPeriod(call)
            } else if (stored?.standing == true) {
                endOpenPeriod(checkedAt)
            }
            HoldAllRow(call.standing, call.since, call.reason, checkedAt)
        }
    }

    private fun openPeriod(call: HoldAllCall) {
        jdbi.withHandle<Unit, Exception> { handle ->
            handle.createUpdate(
                """
                INSERT INTO hold_all_periods (since, ended_at, source_url)
                VALUES (:since, NULL, :reason)
                ON CONFLICT (since) DO NOTHING
                """.trimIndent(),
            )
                .bind("since", call.since)
                .bind("reason", call.reason)
                .execute()
        }
    }

    private fun endOpenPeriod(checkedAt: OffsetDateTime) {
        jdbi.withHandle<Unit, Exception> { handle ->
            val since = handle.createQuery("SELECT since FROM hold_all_periods WHERE ended_at IS NULL")
                .mapTo(OffsetDateTime::class.java)
                .findOne().orElse(null) ?: return@withHandle
            handle.createUpdate("UPDATE hold_all_periods SET ended_at = :endedAt WHERE since = :since AND ended_at IS NULL")
                .bind("endedAt", HoldInvariants.periodEnd(since, checkedAt))
                .bind("since", since)
                .execute()
        }
    }

    private fun writeCeilings(since: OffsetDateTime) {
        val at = roundedToMicros(since)
        jdbi.withHandle<Unit, Exception> { handle ->
            val flags = handle.createQuery("SELECT app, flag, digest, percentage FROM flags")
                .map { rs, _ ->
                    FlagState(rs.getString("app"), rs.getString("flag"), rs.getString("digest"), rs.getObject("percentage") as Int?)
                }
                .list()
            val changesByFlag = handle.createQuery("SELECT app, flag, id, at, to_stage FROM changes")
                .map { rs, _ ->
                    ChangeStep(
                        rs.getString("app"), rs.getString("flag"), rs.getLong("id"),
                        rs.getObject("at", OffsetDateTime::class.java), rs.getObject("to_stage") as Int?,
                    )
                }
                .list()
                .groupBy { it.app to it.flag }
            val batch = handle.prepareBatch(
                """
                INSERT INTO hold_ceilings (since, app, flag, ceiling, digest, percentage)
                VALUES (:since, :app, :flag, :ceiling, :digest, :percentage)
                ON CONFLICT (since, app, flag) DO NOTHING
                """.trimIndent(),
            )
            flags.forEach { flag ->
                val changes = changesByFlag[flag.app to flag.flag].orEmpty()
                val ceiling = ceilingBefore(changes, at)
                HoldInvariants.requireCeiling(ceiling)
                val newer = newerChange(changes, at)
                batch.bind("since", at)
                    .bind("app", flag.app)
                    .bind("flag", flag.flag)
                    .bind("ceiling", ceiling)
                    .bindByType("digest", flag.digest.takeUnless { newer }, String::class.java)
                    .bindByType("percentage", flag.percentage.takeUnless { newer }, Int::class.javaObjectType)
                    .add()
            }
            batch.execute()
        }
    }
}

fun pausedSeconds(rows: List<Pair<OffsetDateTime, OffsetDateTime?>>, clockStart: OffsetDateTime, now: OffsetDateTime): Long {
    val intervals = rows
        .map { (since, endedAt) -> maxOf(since, clockStart) to minOf(now, endedAt ?: now) }
        .filter { (start, end) -> end.isAfter(start) }
        .sortedBy { it.first }
    val merged = mutableListOf<Pair<OffsetDateTime, OffsetDateTime>>()
    for ((start, end) in intervals) {
        val last = merged.lastOrNull()
        if (last != null && !start.isAfter(last.second)) {
            merged[merged.lastIndex] = last.first to maxOf(last.second, end)
        } else {
            merged.add(start to end)
        }
    }
    return merged.sumOf { Duration.between(it.first, it.second).seconds }
}

val HOLD_ALL_MAX_AGE: Duration = Duration.ofMinutes(5)

fun judgeHoldAll(row: HoldAllRow?, now: OffsetDateTime) {
    if (row != null && row.standing) {
        throw ApiException(
            HttpStatus.CONFLICT, "HOLD_ALL",
            "Hold all stands, from ${row.reason}, since ${row.since}. Only the owner ends hold all, with a comment on the owner-items issue. A return still works.",
            detail = mapOf("source_url" to row.reason, "since" to "${row.since}"),
        )
    }
    if (row == null || row.checkedAt.isBefore(now.minus(HOLD_ALL_MAX_AGE))) {
        holdUnknown()
    }
}

fun holdUnknown(): Nothing =
    throw ApiException(
        HttpStatus.SERVICE_UNAVAILABLE, "HOLD_UNKNOWN",
        "The service cannot tell whether hold all stands, because the hold mirror has not checked in within the last 5 minutes, or has never checked in. The mirror checks in at most once each minute. A return still works.",
        retry = true,
    )

data class HoldCeiling(val stage: Int, val digest: String?, val percentage: Int?)

fun judgeRestoreHold(row: HoldAllRow?, now: OffsetDateTime): HoldAllRow {
    if (row == null || row.checkedAt.isBefore(now.minus(HOLD_ALL_MAX_AGE))) {
        holdUnknown()
    }
    if (!row.standing) {
        throw ApiException(
            HttpStatus.CONFLICT, "RESTORE_NO_HOLD",
            "Restore works only while hold all stands. No hold all stands now. To move the flag up, post a confirmed stage record and send the advance call.",
            detail = mapOf("problem" to "no_hold_all"),
        )
    }
    return row
}

fun judgeCeiling(ceiling: HoldCeiling?, since: OffsetDateTime): HoldCeiling {
    if (ceiling == null) {
        throw ApiException(
            HttpStatus.CONFLICT, "HOLD_ALL_NO_CEILING",
            "The service has no stage ceiling for this flag from hold all that began at $since. Restore refuses the call. Tell the platform owner that the ceiling is missing.",
            detail = mapOf("since" to "$since", "problem" to "no_row"),
        )
    }
    if (ceiling.digest == null) {
        throw ApiException(
            HttpStatus.CONFLICT, "HOLD_ALL_NO_CEILING",
            "The flag changed after hold all began at $since, so its stage ceiling holds no digest. Restore refuses the call. Tell the platform owner that the flag changed under hold all.",
            detail = mapOf("since" to "$since", "problem" to "no_digest"),
        )
    }
    return ceiling
}

@Component
class HoldGate(private val jdbi: Jdbi, private val clock: Clock) {
    fun requireHoldAllClear() {
        judgeHoldAll(holdAllRow(), OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC))
    }

    fun holdAllForRestore(): HoldAllRow? = holdAllRow(lock = " FOR SHARE")

    fun ceilingOf(since: OffsetDateTime, app: String, flag: String): HoldCeiling? =
        jdbi.withHandle<HoldCeiling?, Exception> { handle ->
            handle.createQuery("SELECT ceiling, digest, percentage FROM hold_ceilings WHERE since = :since AND app = :app AND flag = :flag")
                .bind("since", since)
                .bind("app", app)
                .bind("flag", flag)
                .map { rs, _ -> HoldCeiling(rs.getInt("ceiling"), rs.getString("digest"), rs.getObject("percentage") as Int?) }
                .findOne().orElse(null)
        }

    private fun holdAllRow(lock: String = ""): HoldAllRow? =
        jdbi.withHandle<HoldAllRow?, Exception> { handle ->
            handle.createQuery("SELECT standing, since, source_url, checked_at FROM holds WHERE scope = 'all'$lock")
                .map { rs, _ ->
                    HoldAllRow(
                        rs.getBoolean("standing"),
                        rs.getObject("since", OffsetDateTime::class.java),
                        rs.getString("source_url"),
                        rs.getObject("checked_at", OffsetDateTime::class.java),
                    )
                }
                .findOne().orElse(null)
        }
}
