package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.time.Duration
import java.util.UUID

class UndoReturnRaisesExposureTest : ApiTest() {
    private val flag = "screen"

    private data class UndoFact(val fromStage: Int, val toStage: Int, val revisionAfter: Long, val proof: String?)

    @Test
    fun `lets a lane-agent undo a return made under hold all, and the stage is the stage before the return`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val result = undo(revisionOf(), changeIdOf("return"), key = LANE)
        assertEquals(200, result.status(), result.text())
        assertEquals(2, stageOf())
    }

    @Test
    fun `lets an operator undo a return made under hold all`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val result = undo(revisionOf(), changeIdOf("return"), key = OPERATOR)
        assertEquals(200, result.status(), result.text())
        assertEquals(2, stageOf())
    }

    @Test
    fun `adds one change row of kind undo that holds the stages, the revision and the proof, and deletes no row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val returnId = changeIdOf("return")
        val revisionBefore = revisionOf()
        val rowsBefore = changeRows()
        val result = undo(revisionBefore, returnId)
        assertEquals(200, result.status(), result.text())
        assertEquals(rowsBefore + 1, changeRows())
        assertEquals(1, countOf("return"))
        assertEquals(returnId, changeIdOf("return"))
        val undo = undoFact(result.json().path("change_id").asLong())
        assertEquals(0, undo.fromStage)
        assertEquals(2, undo.toStage)
        assertEquals(revisionBefore + 1, undo.revisionAfter)
        val proof = mapper.readTree(requireNotNull(undo.proof))
        assertEquals(returnId, proof.path("undone_change_id").asLong())
        assertTrue(proof.path("hold_since").stringValue().isNotEmpty(), result.text())
        assertEquals(2, proof.path("ceiling").asInt())
        assertEquals("sha256:aaa", proof.path("digest").stringValue())
    }

    @Test
    fun `answers an undo of a return with the change_id of its undo row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val result = undo(revisionOf(), changeIdOf("return"))
        assertEquals(200, result.status(), result.text())
        assertEquals(changeIdOf("undo"), result.json().path("change_id").asLong())
    }

    @Test
    fun `answers a repeat of an undo of a return with the same key with the same change_id and writes no second row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val revision = revisionOf()
        val returnId = changeIdOf("return")
        val key = "undo-${UUID.randomUUID()}"
        val first = undo(revision, returnId, idempotencyKey = key)
        assertEquals(200, first.status(), first.text())
        val rowsAfterFirst = changeRows()
        val second = undo(revision, returnId, idempotencyKey = key)
        assertEquals(200, second.status(), second.text())
        assertEquals(first.json().path("change_id").asLong(), second.json().path("change_id").asLong())
        assertEquals(rowsAfterFirst, changeRows())
    }

    @Test
    fun `refuses an undo of a return with UNDO_RAISES_EXPOSURE when the hold mirror has no row, and writes no row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        jdbc.sql("DELETE FROM holds").update()
        val rowsBefore = changeRows()
        val result = undo(revisionOf(), changeIdOf("return"))
        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_RAISES_EXPOSURE", result.code())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of a return with UNDO_RAISES_EXPOSURE after the hold mirror reports that hold all ended`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        mirrorChecksIn(standing = false)
        val rowsBefore = changeRows()
        val result = undo(revisionOf(), changeIdOf("return"))
        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_RAISES_EXPOSURE", result.code())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of a return from a platform-agent with ROLE_REFUSED under hold all and outside it, and writes no row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val rowsBefore = changeRows()
        val under = undo(revisionOf(), changeIdOf("return"), key = PLATFORM)
        assertEquals(403, under.status(), under.text())
        assertEquals("ROLE_REFUSED", under.code())
        mirrorChecksIn(standing = false)
        val outside = undo(revisionOf(), changeIdOf("return"), key = PLATFORM)
        assertEquals(403, outside.status(), outside.text())
        assertEquals("ROLE_REFUSED", outside.code())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of a return with no reason with REASON_REQUIRED, and writes no row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val rowsBefore = changeRows()
        val result = undo(revisionOf(), changeIdOf("return"), reason = null)
        assertEquals(422, result.status(), result.text())
        assertEquals("REASON_REQUIRED", result.code())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of a return with a wrong base_revision with REVISION_MISMATCH, and writes no row`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val rowsBefore = changeRows()
        val result = undo(revisionOf() + 1, changeIdOf("return"))
        assertEquals(409, result.status(), result.text())
        assertEquals("REVISION_MISMATCH", result.code())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of a return that came before hold all began, with HOLD_ALL_ABOVE_CEILING`() {
        atStageTwo()
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        mirrorChecksIn(standing = true)
        val rowsBefore = changeRows()
        val result = undo(revisionOf(), changeIdOf("return"))
        assertEquals(422, result.status(), result.text())
        assertEquals("HOLD_ALL_ABOVE_CEILING", result.code())
        val message = result.json().path("message").stringValue()
        assertTrue(message.startsWith("Hold all allows an undo of a return"), message)
        assertFalse(message.contains("to_stage"), message)
        assertEquals("stage", result.json().path("detail").path("problem").stringValue())
        assertEquals(0, result.json().path("detail").path("ceiling").asInt())
        assertEquals(0, stageOf())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of a return under a standing flag hold, with HOLD_FLAG`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(placeHold(flag).status() == 201)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val rowsBefore = changeRows()
        val result = undo(revisionOf(), changeIdOf("return"))
        assertEquals(409, result.status(), result.text())
        assertEquals("HOLD_FLAG", result.code())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of a return when the hold mirror has not checked in for 5 minutes, with HOLD_UNKNOWN`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        clock.advance(Duration.ofMinutes(6))
        val rowsBefore = changeRows()
        val result = undo(revisionOf(), changeIdOf("return"))
        assertEquals(503, result.status(), result.text())
        assertEquals("HOLD_UNKNOWN", result.code())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of a return to a stage that a refuted record names, with RESTORE_REFUTED`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        check(postStageRecord(flag, revisionOf(), stage = 2).status() == 201)
        check(postStageRecord(flag, revisionOf(), stage = 2, verdict = "refuted").status() == 201)
        val rowsBefore = changeRows()
        val result = undo(revisionOf(), changeIdOf("return"))
        assertEquals(422, result.status(), result.text())
        assertEquals("RESTORE_REFUTED", result.code())
        assertEquals(2, result.json().path("detail").path("stage").asInt())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of a return when no confirmed record stands for the stage below, with NO_CONFIRMED_RECORD`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        jdbc.sql("UPDATE flags SET digest = 'sha256:bbb' WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).update()
        jdbc.sql("UPDATE hold_ceilings SET digest = 'sha256:bbb' WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).update()
        val rowsBefore = changeRows()
        val result = undo(revisionOf(), changeIdOf("return"))
        assertEquals(422, result.status(), result.text())
        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses a second undo of the same return with UNDO_NOT_LATEST`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        val returnId = changeIdOf("return")
        check(undo(revisionOf(), returnId).status() == 200)
        val result = undo(revisionOf(), returnId)
        assertEquals(409, result.status(), result.text())
        assertEquals("UNDO_NOT_LATEST", result.code())
    }

    @Test
    fun `refuses an undo of an undo row with UNDO_OF_UNDO`() {
        atStageTwo()
        mirrorChecksIn(standing = true)
        check(returnFlag(flag, revisionOf(), 0).status() == 200)
        check(undo(revisionOf(), changeIdOf("return")).status() == 200)
        val result = undo(revisionOf(), changeIdOf("undo"))
        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_OF_UNDO", result.code())
    }

    private fun undo(
        revision: Long,
        changeId: Long,
        key: String = LANE,
        reason: String? = "the signal went red after the change",
        idempotencyKey: String = "undo-${UUID.randomUUID()}",
    ): MvcResult {
        val reasonField = reason?.let { ",\"reason\":\"$it\"" }.orEmpty()
        return request(
            "POST", "/api/v1/apps/$app/flags/$flag/undo", key,
            """{"base_revision":$revision,"change_id":$changeId$reasonField}""", idempotencyKey,
        )
    }

    private fun atStageTwo() {
        declareFlag(flag)
        passTheStageMinimum()
        check(nameUser(flag, "user-a", 1).status() == 200)
        val one = advance(flag, 2).also { check(it.status() == 200) }.json().path("revision").asLong()
        passTheStageMinimum()
        val grouped = nameGroup(one)
        check(grouped.status() == 200) { grouped.text() }
        check(recordedAdvance(grouped.json().path("revision").asLong(), stage = 1).status() == 200)
    }

    private fun recordedAdvance(revision: Long, stage: Int): MvcResult {
        check(postStageRecord(flag, revision, stage = stage).status() == 201)
        return advance(flag, revision, record = false)
    }

    private fun nameGroup(revision: Long): MvcResult {
        val endsAt = clock.instant().plusSeconds(3600)
        return request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"name the beta group","group":"beta","members":[{"user":"user-a","ends_at":"$endsAt"}]}""",
            "group-${UUID.randomUUID()}",
        )
    }

    private fun placeHold(flag: String): MvcResult =
        request("POST", "/api/v1/holds", PLATFORM, """{"app":"$app","flag":"$flag","reason":"the signal went red"}""", "hold-${UUID.randomUUID()}")

    private fun revisionOf(): Long = read(flag).json().path("revision").asLong()

    private fun stageOf(): Int = read(flag).json().path("stage").asInt()

    private fun changeIdOf(kind: String): Long =
        jdbc.sql("SELECT max(id) FROM changes WHERE app = :app AND kind = :kind")
            .param("app", app).param("kind", kind)
            .query(Long::class.java).single()

    private fun countOf(kind: String): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND kind = :kind")
            .param("app", app).param("kind", kind)
            .query(Int::class.java).single()

    private fun changeRows(): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app")
            .param("app", app).query(Int::class.java).single()

    private fun undoFact(id: Long): UndoFact =
        jdbc.sql("SELECT from_stage, to_stage, revision_after, proof FROM changes WHERE id = :id")
            .param("id", id)
            .query { rs, _ ->
                UndoFact(rs.getInt("from_stage"), rs.getInt("to_stage"), rs.getLong("revision_after"), rs.getString("proof"))
            }
            .single()
}
