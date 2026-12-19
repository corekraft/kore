package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import dev.kore.flagger.changes.ChangeLog
import dev.kore.flagger.changes.ChangeRow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.web.servlet.MvcResult
import java.time.Duration
import java.time.OffsetDateTime
import java.time.temporal.ChronoUnit
import java.util.UUID

class RestoreRefusalTest : ApiTest() {
    @Autowired private lateinit var changeLog: ChangeLog

    @Test
    fun `refuses a restore when the hold mirror has never checked in, with HOLD_UNKNOWN and retry true`() {
        atStageTwo()
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        jdbc.sql("DELETE FROM holds").update()
        val rows = changeRows()
        val result = restore("screen", revisionOf("screen"), 2)
        assertRefused(result, 503, "HOLD_UNKNOWN", rows)
        assertTrue(result.json().path("retry").asBoolean(), result.text())
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `refuses a restore when the hold mirror last checked in more than 5 minutes ago, with HOLD_UNKNOWN and retry true`() {
        atStageTwo()
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        mirrorChecksIn(standing = true)
        clock.advance(Duration.ofMinutes(6))
        val rows = changeRows()
        val result = restore("screen", revisionOf("screen"), 2)
        assertRefused(result, 503, "HOLD_UNKNOWN", rows)
        assertTrue(result.json().path("retry").asBoolean(), result.text())
    }

    @Test
    fun `refuses a restore of a flag under a standing flag hold, with HOLD_FLAG`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        check(placeHold(flag = "screen").status() == 201)
        val rows = changeRows()
        val result = restore("screen", revisionOf("screen"), 2)
        assertRefused(result, 409, "HOLD_FLAG", rows)
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `refuses a restore of a flag of an app under a standing app hold, with HOLD_APP`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        check(placeHold(flag = null).status() == 201)
        val rows = changeRows()
        val result = restore("screen", revisionOf("screen"), 2)
        assertRefused(result, 409, "HOLD_APP", rows)
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `refuses a restore to a stage when no confirmed record stands for the stage below it, with NO_CONFIRMED_RECORD`() {
        declareFlag("screen")
        clock.advance(Duration.ofSeconds(1))
        recordAdvance("screen", toStage = 2, at = clock.instant().truncatedTo(ChronoUnit.MILLIS).toString())
        clock.advance(Duration.ofSeconds(1))
        mirrorChecksIn(standing = true)
        val rows = changeRows()
        val result = restore("screen", revisionOf("screen"), 2)
        assertRefused(result, 422, "NO_CONFIRMED_RECORD", rows)
        assertEquals(1, result.json().path("detail").path("stage").asInt())
        assertEquals(2, result.json().path("detail").path("to_stage").asInt())
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `refuses a restore to a stage that a refuted record names, even when a confirmed record also stands, with RESTORE_REFUTED`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        check(postStageRecord("screen", revisionOf("screen"), stage = 2).status() == 201)
        check(postStageRecord("screen", revisionOf("screen"), stage = 2, verdict = "refuted").status() == 201)
        val rows = changeRows()
        val result = restore("screen", revisionOf("screen"), 2)
        assertRefused(result, 422, "RESTORE_REFUTED", rows)
        assertEquals(2, result.json().path("detail").path("stage").asInt())
        assertEquals(0, stageOf("screen"))
    }

    private fun assertRefused(result: MvcResult, status: Int, code: String, rowsBefore: Int) {
        assertEquals(status, result.status(), result.text())
        assertEquals(code, result.code(), result.text())
        assertEquals(rowsBefore, changeRows(), "a refused restore writes no change row")
    }

    private fun restore(flag: String, revision: Long, toStage: Int): MvcResult = request(
        "POST", "/api/v1/apps/$app/flags/$flag/restore", OPERATOR,
        """{"base_revision":$revision,"to_stage":$toStage,"reason":"the signal is green again"}""", "restore-${UUID.randomUUID()}",
    )

    private fun placeHold(flag: String?): MvcResult {
        val scope = if (flag == null) "" else """"flag":"$flag","""
        return request("POST", "/api/v1/holds", PLATFORM, """{"app":"$app",$scope"reason":"the signal went red"}""", "hold-${UUID.randomUUID()}")
    }

    private fun revisionOf(flag: String): Long = read(flag).json().path("revision").asLong()

    private fun stageOf(flag: String): Int = read(flag).json().path("stage").asInt()

    private fun changeRows(): Int = jdbc.sql("SELECT count(*) FROM changes WHERE app = :app").param("app", app).query(Int::class.java).single()

    private fun nameGroup(flag: String, revision: Long): MvcResult {
        val endsAt = clock.instant().plusSeconds(3600)
        return request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"name the beta group","group":"beta","members":[{"user":"user-a","ends_at":"$endsAt"}]}""",
            "group-${UUID.randomUUID()}",
        )
    }

    private fun atStageTwo() {
        declareFlag("screen")
        passTheStageMinimum()
        check(nameUser("screen", "user-a", 1).status() == 200)
        val one = advance("screen", 2).also { check(it.status() == 200) }.json().path("revision").asLong()
        passTheStageMinimum()
        val grouped = nameGroup("screen", one)
        check(grouped.status() == 200) { grouped.text() }
        val revision = grouped.json().path("revision").asLong()
        check(postStageRecord("screen", revision, stage = 1).status() == 201)
        check(advance("screen", revision, record = false).status() == 200)
    }

    private fun recordAdvance(flag: String, toStage: Int, at: String) {
        changeLog.append(
            ChangeRow(
                app, flag, "advance", OffsetDateTime.parse(at), Caller("lane-agent-test", Role.LANE_AGENT, null),
                "stage proof is green", null, null, 0, toStage, 2, "advance-$app-$flag-$toStage", "sha256:test", 200, "{}",
            ),
        )
    }
}
