package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.util.UUID

class RetryTest : ApiTest() {
    private data class FlagRow(val stage: Int, val revision: Long, val clockStart: Instant?, val percentage: Int?)

    private fun retry(flag: String, revision: Long, key: String = LANE, idempotencyKey: String = UUID.randomUUID().toString()): MvcResult =
        request(
            "POST", "/api/v1/apps/$app/flags/$flag/retry", key,
            """{"base_revision":$revision,"reason":"the fix is in the next run"}""",
            idempotencyKey,
        )

    private fun refutedStage(flag: String = "screen") {
        declareFlag(flag)
        check(postStageRecord(flag, 1, verdict = "refuted").status() == 201)
    }

    private fun placeHold(flag: String?): MvcResult {
        val scope = if (flag == null) "" else ",\"flag\":\"$flag\""
        return request("POST", "/api/v1/holds", PLATFORM, "{\"app\":\"$app\"$scope,\"reason\":\"the signal went red\"}", UUID.randomUUID().toString())
    }

    private fun flagRow(flag: String = "screen") =
        jdbc.sql("SELECT stage, revision, stage_clock_starts_at, percentage FROM flags WHERE app = :app AND flag = :flag")
            .param("app", app)
            .param("flag", flag)
            .query { rs, _ ->
                FlagRow(
                    rs.getInt("stage"),
                    rs.getLong("revision"),
                    rs.getObject("stage_clock_starts_at", OffsetDateTime::class.java)?.toInstant(),
                    rs.getInt("percentage").takeUnless { rs.wasNull() },
                )
            }
            .single()

    private fun recordRows(): List<String?> =
        jdbc.sql("SELECT CAST(row_to_json(r) AS text) FROM stage_records r WHERE r.app = :app ORDER BY r.id")
            .param("app", app)
            .query(String::class.java)
            .list()

    private fun audienceRows(flag: String = "screen"): List<String?> =
        jdbc.sql("SELECT CAST(row_to_json(a) AS text) FROM audiences a WHERE a.app = :app AND a.flag = :flag ORDER BY 1")
            .param("app", app)
            .param("flag", flag)
            .query(String::class.java)
            .list()

    private fun recordId(): Long = jdbc.sql("SELECT id FROM stage_records WHERE app = :app").param("app", app).query(Long::class.java).single()

    private fun retryRows(): List<Long?> =
        jdbc.sql("SELECT id FROM changes WHERE app = :app AND kind = 'retry' ORDER BY id").param("app", app).query(Long::class.java).list()

    private fun problemOf(result: MvcResult) = result.json().path("detail").path("problem").stringValue("")

    @Test
    fun `a lane-agent retry after a refuted record answers 200, keeps the stage and moves the clock start`() {
        refutedStage()
        moveClock(Duration.ofHours(1))
        val before = flagRow()

        val result = retry("screen", 1, key = LANE)

        assertEquals(200, result.status())
        assertEquals(0, result.json().path("stage").asInt())
        assertEquals(2, result.json().path("revision").asInt())
        val after = flagRow()
        assertEquals(0, after.stage)
        assertEquals(2, after.revision)
        assertNotEquals(before.clockStart, after.clockStart)
        assertTrue(Duration.between(clock.instant(), after.clockStart).seconds in 29..31)
    }

    @Test
    fun `a platform-agent retry after a refuted record answers 200, keeps the stage and moves the clock start`() {
        refutedStage()
        moveClock(Duration.ofHours(1))
        val before = flagRow()

        val result = retry("screen", 1, key = PLATFORM)

        assertEquals(200, result.status())
        val after = flagRow()
        assertEquals(0, after.stage)
        assertEquals(2, after.revision)
        assertNotEquals(before.clockStart, after.clockStart)
    }

    @Test
    fun `a retry leaves the refuted stage record as it was`() {
        refutedStage()
        val before = recordRows()

        assertEquals(200, retry("screen", 1).status())

        assertEquals(before, recordRows())
    }

    @Test
    fun `the retry row holds who, why, the stage, the revision after and the refuted record`() {
        refutedStage()
        val id = recordId()

        retry("screen", 1, key = LANE)

        val row =
            jdbc.sql("SELECT actor, role, reason, from_stage, to_stage, revision_after FROM changes WHERE app = :app AND kind = 'retry'")
                .param("app", app)
                .query { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4), rs.getInt(5), rs.getLong(6)) }
                .single()
        assertEquals(listOf("lane-agent-test", "lane-agent", "the fix is in the next run", 0, 0, 2L), row)
        val proof = jdbc.sql("SELECT proof FROM changes WHERE app = :app AND kind = 'retry'").param("app", app).query(String::class.java).single()
        assertEquals(
            mapper.readTree("""{"source":"live-run","reference":"run-0001","digest":"sha256:aaa","record_id":$id,"verdict":"refuted"}"""),
            mapper.readTree(proof),
        )
    }

    @Test
    fun `the answer holds the change_id of the one retry row`() {
        refutedStage()

        val result = retry("screen", 1)

        assertEquals(retryRows().single(), result.json().path("change_id").asLong())
    }

    @Test
    fun `a replay of the same Idempotency-Key answers the same change_id and writes no second row`() {
        refutedStage()
        val key = UUID.randomUUID().toString()
        val first = retry("screen", 1, idempotencyKey = key)

        val second = retry("screen", 1, idempotencyKey = key)

        assertEquals(first.json().path("change_id").asLong(), second.json().path("change_id").asLong())
        assertEquals("true", second.response.getHeader("Idempotent-Replayed"))
        assertEquals(1, retryRows().size)
    }

    @Test
    fun `an operator gets 403 ROLE_REFUSED and writes no retry row`() {
        refutedStage()

        val result = retry("screen", 1, key = OPERATOR)

        assertEquals(403, result.status())
        assertEquals("ROLE_REFUSED", result.code())
        assertEquals(emptyList<Long>(), retryRows())
    }

    @Test
    fun `a flag hold refuses a retry with HOLD_FLAG and writes no retry row`() {
        refutedStage()
        check(placeHold(flag = "screen").status() == 201)

        val result = retry("screen", 1)

        assertEquals(409, result.status())
        assertEquals("HOLD_FLAG", result.code())
        assertEquals(emptyList<Long>(), retryRows())
    }

    @Test
    fun `an app hold refuses a retry with HOLD_APP and writes no retry row`() {
        refutedStage()
        check(placeHold(flag = null).status() == 201)

        val result = retry("screen", 1)

        assertEquals(409, result.status())
        assertEquals("HOLD_APP", result.code())
        assertEquals(emptyList<Long>(), retryRows())
    }

    @Test
    fun `a standing hold all refuses a retry with HOLD_ALL and writes no retry row`() {
        refutedStage()
        mirrorChecksIn(standing = true)

        val result = retry("screen", 1)

        assertEquals(409, result.status())
        assertEquals("HOLD_ALL", result.code())
        assertEquals(emptyList<Long>(), retryRows())
    }

    @Test
    fun `a missing hold-all row refuses a retry with HOLD_UNKNOWN and writes no retry row`() {
        refutedStage()
        jdbc.sql("DELETE FROM holds").update()

        val result = retry("screen", 1)

        assertEquals(503, result.status())
        assertEquals("HOLD_UNKNOWN", result.code())
        assertEquals(emptyList<Long>(), retryRows())
    }

    @Test
    fun `a flag with no stage record gives RETRY_NOT_REFUTED with problem no_record`() {
        declareFlag("screen")

        val result = retry("screen", 1)

        assertEquals(422, result.status())
        assertEquals("RETRY_NOT_REFUTED", result.code())
        assertEquals(mapper.readTree("""{"stage":0,"problem":"no_record"}"""), result.json().path("detail"))
        assertEquals(emptyList<Long>(), retryRows())
    }

    @Test
    fun `a flag whose newest stage record is confirmed gives RETRY_NOT_REFUTED with problem verdict_not_refuted`() {
        declareFlag("screen")
        check(postStageRecord("screen", 1).status() == 201)

        val result = retry("screen", 1)

        assertEquals(422, result.status())
        assertEquals("RETRY_NOT_REFUTED", result.code())
        assertEquals(mapper.readTree("""{"stage":0,"problem":"verdict_not_refuted","verdict":"confirmed"}"""), result.json().path("detail"))
        assertEquals(emptyList<Long>(), retryRows())
    }

    @Test
    fun `a refuted record that a retry already names gives RETRY_NOT_REFUTED with problem already_retried`() {
        refutedStage()
        check(retry("screen", 1).status() == 200)
        val id = recordId()

        val result = retry("screen", 2)

        assertEquals(422, result.status())
        assertEquals("RETRY_NOT_REFUTED", result.code())
        assertEquals(mapper.readTree("""{"stage":0,"problem":"already_retried","record_id":$id}"""), result.json().path("detail"))
        assertEquals(1, retryRows().size)
    }

    @Test
    fun `an older confirmed record does not carry the flag past a newer refuted record after a retry`() {
        declareFlag("screen")
        check(postStageRecord("screen", 1).status() == 201)
        check(postStageRecord("screen", 1, verdict = "refuted").status() == 201)
        check(retry("screen", 1).status() == 200)

        val result = advance("screen", 2, record = false)

        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals(mapper.readTree("""{"stage":0,"problem":"verdict_not_confirmed","verdict":"refuted"}"""), result.json().path("detail"))
        assertEquals(0, flagRow().stage)
    }

    @Test
    fun `after a retry, advance refuses until a confirmed record is posted after the retry`() {
        declareFlag("screen")
        check(nameUser("screen", "user-a", 1).status() == 200)
        check(postStageRecord("screen", 2, verdict = "refuted").status() == 201)
        check(retry("screen", 2).status() == 200)

        assertEquals("verdict_not_confirmed", problemOf(advance("screen", 3, record = false)))

        passTheStageMinimum()
        check(nameUser("screen", "user-a", 3).status() == 200)
        check(postStageRecord("screen", 3).status() == 201)

        assertEquals(200, advance("screen", 4, record = false).status())
        assertEquals(1, flagRow().stage)
    }

    @Test
    fun `a retry leaves the stage, the audience and the percentage as they were`() {
        declareFlag("screen")
        check(nameUser("screen", "user-a", 1).status() == 200)
        jdbc.sql("UPDATE flags SET stage = 3, percentage = 25 WHERE app = :app AND flag = 'screen'").param("app", app).update()
        check(postStageRecord("screen", 2, stage = 3, verdict = "refuted").status() == 201)
        val before = flagRow()
        val audienceBefore = audienceRows()
        moveClock(Duration.ofHours(1))

        assertEquals(200, retry("screen", 2).status())

        val after = flagRow()
        assertEquals(before.stage, after.stage)
        assertEquals(25, after.percentage)
        assertEquals(before.revision + 1, after.revision)
        assertNotEquals(before.clockStart, after.clockStart)
        assertEquals(audienceBefore, audienceRows())
    }

}
