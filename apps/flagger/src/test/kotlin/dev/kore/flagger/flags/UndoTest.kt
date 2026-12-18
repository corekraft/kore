package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.util.UUID

class UndoTest : ApiTest() {
    @Test
    fun `an undo adds a row of kind undo and keeps the advance row in the history`() {
        atStageTwo()
        val rowsBefore = count("TRUE")
        val advancesBefore = count("kind = 'advance'")
        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "advance"))
        assertEquals(200, result.status(), result.text())
        assertEquals(rowsBefore + 1, count("TRUE"))
        assertEquals(1, count("kind = 'undo'"))
        assertEquals(advancesBefore, count("kind = 'advance'"))
    }

    @Test
    fun `answers an undo with the change_id of the new undo row`() {
        atStageTwo()
        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "advance"))
        assertEquals(200, result.status(), result.text())
        assertEquals(changeIdOf("screen", "undo"), result.json().path("change_id").asLong())
    }

    @Test
    fun `a repeat of an undo with the same key answers the same change_id and writes no second row`() {
        atStageTwo()
        val base = revisionOf("screen")
        val advance = changeIdOf("screen", "advance")
        val key = "undo-${UUID.randomUUID()}"
        val first = undo("screen", base, advance, idempotencyKey = key)
        val rowsAfterFirst = count("TRUE")
        val second = undo("screen", base, advance, idempotencyKey = key)
        assertEquals(200, second.status(), second.text())
        assertEquals(first.json().path("change_id").asLong(), second.json().path("change_id").asLong())
        assertEquals(rowsAfterFirst, count("TRUE"))
    }

    @Test
    fun `leaves the flag at stage 1 with revision plus one and no stage clock, for an undo with a reason and no proof`() {
        atStageTwo()
        val base = revisionOf("screen")
        val result = undo("screen", base, changeIdOf("screen", "advance"))
        assertEquals(200, result.status(), result.text())
        val flag = read("screen").json()
        assertEquals(1, flag.path("stage").asInt())
        assertEquals(base + 1, flag.path("revision").asLong())
        assertTrue(flag.path("clock_starts_at").isNull, result.text())
    }

    @Test
    fun `refuses an undo of a change that is not the latest, with UNDO_NOT_LATEST and the latest_change_id`() {
        atStageTwo()
        val rowsBefore = count("TRUE")
        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "declare"))
        assertEquals(409, result.status(), result.text())
        assertEquals("UNDO_NOT_LATEST", result.code())
        assertEquals(changeIdOf("screen", "advance"), result.json().path("detail").path("latest_change_id").asLong())
        assertEquals(rowsBefore, count("TRUE"))
    }

    @Test
    fun `refuses an undo of an undo, with UNDO_OF_UNDO`() {
        atStageTwo()
        check(undo("screen", revisionOf("screen"), changeIdOf("screen", "advance")).status() == 200)
        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "undo"))
        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_OF_UNDO", result.code())
        assertEquals(1, count("kind = 'undo'"))
    }

    @Test
    fun `refuses an undo when the latest change is a declare, with UNDO_KIND_REFUSED and the kind declare`() {
        declareFlag("screen")
        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "declare"))
        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_KIND_REFUSED", result.code())
        assertEquals("declare", result.json().path("detail").path("kind").stringValue())
        assertEquals(0, count("kind = 'undo'"))
    }

    @Test
    fun `refuses an undo of an advance that a refuted record of its from_stage names, with UNDO_REFUTED`() {
        atStageTwo()
        check(postStageRecord("screen", revisionOf("screen"), stage = 1, verdict = "refuted").status() == 201)
        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "advance"))
        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_REFUTED", result.code())
        assertEquals("refuted_record", result.json().path("detail").path("problem").stringValue())
        assertEquals(1, result.json().path("detail").path("stage").asInt())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `refuses an undo with a wrong base_revision, with REVISION_MISMATCH`() {
        atStageTwo()
        val result = undo("screen", revisionOf("screen") + 1, changeIdOf("screen", "advance"))
        assertEquals(409, result.status(), result.text())
        assertEquals("REVISION_MISMATCH", result.code())
        assertEquals(2, stageOf("screen"))
    }

    @Test
    fun `refuses an undo from the reader role, with ROLE_REFUSED`() {
        atStageTwo()
        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "advance"), key = READER_KEY)
        assertEquals(403, result.status(), result.text())
        assertEquals("ROLE_REFUSED", result.code())
        assertEquals(2, stageOf("screen"))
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

    private fun undo(
        flag: String,
        revision: Long,
        changeId: Long,
        key: String = PLATFORM,
        idempotencyKey: String = "undo-${UUID.randomUUID()}",
    ): MvcResult = request(
        "POST", "/api/v1/apps/$app/flags/$flag/undo", key,
        """{"base_revision":$revision,"change_id":$changeId,"reason":"the signal went red after the advance"}""", idempotencyKey,
    )

    private fun revisionOf(flag: String): Long = read(flag).json().path("revision").asLong()

    private fun stageOf(flag: String): Int = read(flag).json().path("stage").asInt()

    private fun changeIdOf(flag: String, kind: String): Long =
        jdbc.sql("SELECT max(id) FROM changes WHERE app = :app AND flag = :flag AND kind = :kind")
            .param("app", app).param("flag", flag).param("kind", kind)
            .query(Long::class.java).single()

    private fun count(filter: String): Int = jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND $filter")
        .param("app", app).query(Int::class.java).single()
}
