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
import java.util.UUID

class RestoreTest : ApiTest() {
    @Autowired private lateinit var changeLog: ChangeLog

    private data class ChangeFact(val kind: String, val fromStage: Int, val toStage: Int)

    @Test
    fun `restores a flag that a return turned off under hold all, up to its stage`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        val result = restore("screen", revisionOf("screen"), 2)
        assertEquals(200, result.status(), result.text())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `restores a flag that a return stepped down to stage 1 under hold all, up to stage 2`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 1).status() == 200)
        val result = restore("screen", revisionOf("screen"), 2)
        assertEquals(200, result.status(), result.text())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `refuses a restore above the stage ceiling of a flag at stage 2 and leaves the stage as it was`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        val result = restore("screen", revisionOf("screen"), 3)
        assertEquals(422, result.status(), result.text())
        assertEquals("HOLD_ALL_ABOVE_CEILING", result.code())
        assertEquals("stage", result.json().path("detail").path("problem").stringValue())
        assertEquals(2, result.json().path("detail").path("ceiling").asInt())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `refuses a restore of a flag that was off when hold all began, and the flag stays off`() {
        declareFlag("screen")
        mirrorChecksIn(standing = true)
        val result = restore("screen", revisionOf("screen"), 1)
        assertEquals(422, result.status(), result.text())
        assertEquals("HOLD_ALL_ABOVE_CEILING", result.code())
        assertEquals(0, result.json().path("detail").path("ceiling").asInt())
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `refuses a restore when no hold all stands, with problem no_hold_all`() {
        atStageTwo()
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        mirrorChecksIn(standing = false)
        val result = restore("screen", revisionOf("screen"), 2)
        assertEquals(409, result.status(), result.text())
        assertEquals("RESTORE_NO_HOLD", result.code())
        assertEquals("no_hold_all", result.json().path("detail").path("problem").stringValue())
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `refuses a restore after the hold mirror reports that hold all ends, with problem no_hold_all`() {
        atStageTwo()
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        mirrorChecksIn(standing = true)
        mirrorChecksIn(standing = false)
        val result = restore("screen", revisionOf("screen"), 2)
        assertEquals(409, result.status(), result.text())
        assertEquals("RESTORE_NO_HOLD", result.code())
        assertEquals("no_hold_all", result.json().path("detail").path("problem").stringValue())
    }

    @Test
    fun `refuses a restore when the hold mirror has not checked in for 5 minutes, with HOLD_UNKNOWN`() {
        atStageTwo()
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        mirrorChecksIn(standing = true)
        clock.advance(Duration.ofMinutes(6))
        val result = restore("screen", revisionOf("screen"), 2)
        assertEquals(503, result.status(), result.text())
        assertEquals("HOLD_UNKNOWN", result.code())
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `refuses a restore when the ceiling row of the flag is gone, with problem no_row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        jdbc.sql("DELETE FROM hold_ceilings WHERE app = :app AND flag = :flag").param("app", app).param("flag", "screen").update()
        val result = restore("screen", revisionOf("screen"), 3)
        assertEquals(409, result.status(), result.text())
        assertEquals("HOLD_ALL_NO_CEILING", result.code())
        assertEquals("no_row", result.json().path("detail").path("problem").stringValue())
        assertTrue(result.json().path("detail").path("since").stringValue().isNotEmpty(), result.text())
    }

    @Test
    fun `refuses a restore when a change after the start of hold all left the ceiling with no digest`() {
        atStageTwo()
        recordAdvance("screen", toStage = 2, at = clock.instant().plusSeconds(60).toString())
        mirrorChecksIn(standing = true)
        val result = restore("screen", revisionOf("screen"), 3)
        assertEquals(409, result.status(), result.text())
        assertEquals("HOLD_ALL_NO_CEILING", result.code())
        assertEquals("no_digest", result.json().path("detail").path("problem").stringValue())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `refuses a restore from platform-agent, app and hold-mirror with ROLE_REFUSED`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        listOf(PLATFORM, APP_KEY, HOLD_MIRROR).forEach { key ->
            val result = restore("screen", revisionOf("screen"), 2, key = key)
            assertEquals(403, result.status(), result.text())
            assertEquals("ROLE_REFUSED", result.code())
        }
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `lets a lane-agent restore a flag under hold all`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        val result = restore("screen", revisionOf("screen"), 2, key = LANE)
        assertEquals(200, result.status(), result.text())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `lets an operator restore a flag under hold all`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        val result = restore("screen", revisionOf("screen"), 2, key = OPERATOR)
        assertEquals(200, result.status(), result.text())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `refuses a restore with a stale base revision with REVISION_MISMATCH`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        val stale = revisionOf("screen")
        check(returnFlag("screen", stale, 0).status() == 200)
        val result = restore("screen", stale, 2)
        assertEquals(409, result.status(), result.text())
        assertEquals("REVISION_MISMATCH", result.code())
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `refuses a to_stage that is not above the current stage with FIELD_INVALID`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        val result = restore("screen", revisionOf("screen"), 2)
        assertEquals(400, result.status(), result.text())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(2, result.json().path("detail").path("stage").asInt())
        assertEquals(2, result.json().path("detail").path("to_stage").asInt())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `answers a restore with the id of a change row of kind restore that holds the stages it moved`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        val result = restore("screen", revisionOf("screen"), 2)
        assertEquals(200, result.status(), result.text())
        val row = changeFact(result.json().path("change_id").asLong())
        assertEquals("restore", row.kind)
        assertEquals(0, row.fromStage)
        assertEquals(2, row.toStage)
    }

    @Test
    fun `a repeat of a restore with the same key answers the same change_id and writes no second row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        val base = revisionOf("screen")
        val key = "restore-${UUID.randomUUID()}"
        val first = restore("screen", base, 2, idempotencyKey = key)
        val second = restore("screen", base, 2, idempotencyKey = key)
        assertEquals(200, second.status(), second.text())
        assertEquals(first.json().path("change_id").asLong(), second.json().path("change_id").asLong())
        assertEquals(1, count("kind = 'restore'"))
    }

    @Test
    fun `a refused restore writes no change row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        val rowsBefore = count("TRUE")
        val result = restore("screen", revisionOf("screen"), 3)
        assertEquals(422, result.status(), result.text())
        assertEquals(rowsBefore, count("TRUE"))
        assertEquals(0, stageOf("screen"))
    }

    @Test
    fun `refuses a restore after the digest of the flag changed under hold all, with HOLD_ALL_DIGEST, and the stage stays`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 1).status() == 200)
        jdbc.sql("UPDATE flags SET digest = 'sha256:bbb' WHERE app = :app AND flag = :flag").param("app", app).param("flag", "screen").update()
        val result = restore("screen", revisionOf("screen"), 2)
        assertEquals(409, result.status(), result.text())
        assertEquals("HOLD_ALL_DIGEST", result.code())
        assertEquals("sha256:bbb", result.json().path("detail").path("digest").stringValue())
        assertEquals("sha256:aaa", result.json().path("detail").path("ceiling_digest").stringValue())
        assertEquals(1, stageOf("screen"))
    }

    @Test
    fun `refuses a restore to stage 3 when the percentage of the flag is above the ceiling percentage, with problem percentage`() {
        atStageThree()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 2).status() == 200)
        jdbc.sql("UPDATE flags SET percentage = 20 WHERE app = :app AND flag = :flag").param("app", app).param("flag", "screen").update()
        val result = restore("screen", revisionOf("screen"), 3)
        assertEquals(422, result.status(), result.text())
        assertEquals("HOLD_ALL_ABOVE_CEILING", result.code())
        assertEquals("percentage", result.json().path("detail").path("problem").stringValue())
        assertEquals(20, result.json().path("detail").path("percentage").asInt())
        assertEquals(10, result.json().path("detail").path("ceiling_percentage").asInt())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `restores to stage 3 with the percentage unchanged, and the percentage stays as it was`() {
        atStageThree()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 2).status() == 200)
        val result = restore("screen", revisionOf("screen"), 3)
        assertEquals(200, result.status(), result.text())
        assertEquals(3, stageOf("screen"))
        assertEquals(10, percentageOf("screen"))
    }

    @Test
    fun `refuses a restore to stage 3 when the ceiling holds no percentage and the flag has one, with problem percentage`() {
        atStageThree()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 2).status() == 200)
        jdbc.sql("UPDATE hold_ceilings SET percentage = NULL WHERE app = :app AND flag = :flag").param("app", app).param("flag", "screen").update()
        val result = restore("screen", revisionOf("screen"), 3)
        assertEquals(422, result.status(), result.text())
        assertEquals("HOLD_ALL_ABOVE_CEILING", result.code())
        assertEquals("percentage", result.json().path("detail").path("problem").stringValue())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `restores to stage 3 when the flag has no percentage, since the percentage check passes`() {
        atStageThree()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 2).status() == 200)
        jdbc.sql("UPDATE flags SET percentage = NULL WHERE app = :app AND flag = :flag").param("app", app).param("flag", "screen").update()
        val result = restore("screen", revisionOf("screen"), 3)
        assertEquals(200, result.status(), result.text())
        assertEquals(3, stageOf("screen"))
    }

    @Test
    fun `leaves the hold tables as they were after an accepted restore`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag("screen", revisionOf("screen"), 0).status() == 200)
        val before = holdTables()
        val result = restore("screen", revisionOf("screen"), 2)
        assertEquals(200, result.status(), result.text())
        assertEquals(before, holdTables())
    }

    @Test
    fun `leaves the hold tables as they were after a refused restore`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        val before = holdTables()
        val result = restore("screen", revisionOf("screen"), 3)
        assertEquals(422, result.status(), result.text())
        assertEquals(before, holdTables())
    }

    private fun restore(
        flag: String,
        revision: Long,
        toStage: Int,
        key: String = OPERATOR,
        idempotencyKey: String = "restore-${UUID.randomUUID()}",
    ): MvcResult = request(
        "POST", "/api/v1/apps/$app/flags/$flag/restore", key,
        """{"base_revision":$revision,"to_stage":$toStage,"reason":"the signal is green again"}""", idempotencyKey,
    )

    private fun revisionOf(flag: String): Long = read(flag).json().path("revision").asLong()

    private fun stageOf(flag: String): Int = read(flag).json().path("stage").asInt()

    private fun changeFact(id: Long): ChangeFact = jdbc.sql("SELECT kind, from_stage, to_stage FROM changes WHERE id = :id")
        .param("id", id)
        .query { rs, _ -> ChangeFact(rs.getString("kind"), rs.getInt("from_stage"), rs.getInt("to_stage")) }
        .single()

    private fun count(filter: String): Int = jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND $filter")
        .param("app", app).query(Int::class.java).single()

    private fun nameGroup(flag: String, revision: Long): MvcResult {
        val endsAt = clock.instant().plusSeconds(3600)
        return request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"name the beta group","group":"beta","members":[{"user":"user-a","ends_at":"$endsAt"}]}""",
            "group-${UUID.randomUUID()}",
        )
    }

    private fun recordedAdvance(flag: String, revision: Long, stage: Int): MvcResult {
        check(postStageRecord(flag, revision, stage = stage).status() == 201)
        return advance(flag, revision, record = false)
    }

    private fun atStageTwo() {
        declareFlag("screen")
        passTheStageMinimum()
        check(nameUser("screen", "user-a", 1).status() == 200)
        val one = advance("screen", 2).also { check(it.status() == 200) }.json().path("revision").asLong()
        passTheStageMinimum()
        val grouped = nameGroup("screen", one)
        check(grouped.status() == 200) { grouped.text() }
        check(recordedAdvance("screen", grouped.json().path("revision").asLong(), stage = 1).status() == 200)
    }

    private fun atStageThree() {
        atStageTwo()
        passTheStageMinimum()
        val percentage = setPercentage("screen", revisionOf("screen"), 10)
        check(percentage.status() == 200) { percentage.text() }
        check(recordedAdvance("screen", percentage.json().path("revision").asLong(), stage = 2).status() == 200)
    }

    private fun setPercentage(flag: String, revision: Long, percentage: Int): MvcResult =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"set the share of the test","percentage":$percentage}""",
            "percentage-${UUID.randomUUID()}",
        )

    private fun percentageOf(flag: String): Int? = jdbc.sql("SELECT percentage FROM flags WHERE app = :app AND flag = :flag")
        .param("app", app).param("flag", flag)
        .query { rs, _ -> rs.getObject("percentage") as Int? }
        .single()

    private fun holdTables(): List<List<Map<String, Any?>>> = listOf(
        "SELECT * FROM holds ORDER BY scope",
        "SELECT * FROM hold_all_periods ORDER BY since",
        "SELECT * FROM hold_ceilings ORDER BY app, flag, since",
    ).map { sql -> jdbc.sql(sql).query().listOfRows() }

    private fun recordAdvance(flag: String, toStage: Int, at: String) {
        changeLog.append(
            ChangeRow(
                app, flag, "advance", OffsetDateTime.parse(at), Caller("lane-agent-test", Role.LANE_AGENT, null),
                "stage proof is green", null, null, 0, toStage, 2, "advance-$app-$flag-$toStage", "sha256:test", 200, "{}",
            ),
        )
    }
}
