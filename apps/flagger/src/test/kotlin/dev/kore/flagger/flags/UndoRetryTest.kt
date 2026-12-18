package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.util.UUID

class UndoRetryTest : ApiTest() {
    private fun retry(flag: String, revision: Long, key: String = LANE): MvcResult =
        request(
            "POST", "/api/v1/apps/$app/flags/$flag/retry", key,
            """{"base_revision":$revision,"reason":"the fix is in the next run"}""",
            UUID.randomUUID().toString(),
        )

    private fun undo(
        flag: String,
        revision: Long,
        changeId: Long,
        key: String = PLATFORM,
        idempotencyKey: String = UUID.randomUUID().toString(),
    ): MvcResult = request(
        "POST", "/api/v1/apps/$app/flags/$flag/undo", key,
        """{"base_revision":$revision,"change_id":$changeId,"reason":"the retry went to the wrong run"}""", idempotencyKey,
    )

    private fun retriedFlag(): Long {
        declareFlag("screen")
        check(postStageRecord("screen", 1, verdict = "refuted").status() == 201)
        check(retry("screen", 1).status() == 200)
        return changeIdOf("screen", "retry")
    }

    private fun revisionOf(flag: String): Long = read(flag).json().path("revision").asLong()

    private fun stageOf(flag: String): Int = read(flag).json().path("stage").asInt()

    private fun changeIdOf(flag: String, kind: String): Long =
        jdbc.sql("SELECT max(id) FROM changes WHERE app = :app AND flag = :flag AND kind = :kind")
            .param("app", app).param("flag", flag).param("kind", kind)
            .query(Long::class.java).single()

    private fun count(filter: String): Int = jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND $filter")
        .param("app", app).query(Int::class.java).single()

    private fun recordRows(): List<String?> =
        jdbc.sql("SELECT CAST(row_to_json(r) AS text) FROM stage_records r WHERE r.app = :app ORDER BY r.id")
            .param("app", app)
            .query(String::class.java)
            .list()

    private fun audienceRows(flag: String): List<String?> =
        jdbc.sql("SELECT CAST(row_to_json(a) AS text) FROM audiences a WHERE a.app = :app AND a.flag = :flag ORDER BY 1")
            .param("app", app).param("flag", flag)
            .query(String::class.java)
            .list()

    private fun percentageOf(flag: String): Int =
        jdbc.sql("SELECT percentage FROM flags WHERE app = :app AND flag = :flag")
            .param("app", app).param("flag", flag)
            .query(Int::class.java).single()

    @Test
    fun `an undo of a retry answers 200 and keeps the stage, the audience and the percentage`() {
        declareFlag("screen")
        check(nameUser("screen", "user-a", 1).status() == 200)
        jdbc.sql("UPDATE flags SET stage = 3, percentage = 25 WHERE app = :app AND flag = 'screen'").param("app", app).update()
        check(postStageRecord("screen", 2, stage = 3, verdict = "refuted").status() == 201)
        check(retry("screen", 2).status() == 200)
        val audienceBefore = audienceRows("screen")

        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "retry"))

        assertEquals(200, result.status(), result.text())
        assertEquals(3, stageOf("screen"))
        assertEquals(25, percentageOf("screen"))
        assertEquals(audienceBefore, audienceRows("screen"))
    }

    @Test
    fun `an undo of a retry sets the revision to the old value plus 1 and clears the stage clock`() {
        val retryId = retriedFlag()
        assertTrue(read("screen").json().path("clock_starts_at").isString, "the retry starts the stage clock")
        val base = revisionOf("screen")

        val result = undo("screen", base, retryId)

        assertEquals(200, result.status(), result.text())
        val flag = read("screen").json()
        assertEquals(base + 1, flag.path("revision").asLong())
        assertTrue(flag.path("clock_starts_at").isNull, result.text())
    }

    @Test
    fun `an undo of a retry adds one undo row and deletes no row, so the retry row stays`() {
        val retryId = retriedFlag()
        val rowsBefore = count("TRUE")

        val result = undo("screen", revisionOf("screen"), retryId)

        assertEquals(200, result.status(), result.text())
        assertEquals(rowsBefore + 1, count("TRUE"))
        assertEquals(1, count("kind = 'undo'"))
        assertEquals(1, count("kind = 'retry'"))
    }

    @Test
    fun `the undo row holds the retry as its proof, the stage on both sides and the revision after`() {
        val retryId = retriedFlag()
        val base = revisionOf("screen")

        check(undo("screen", base, retryId).status() == 200)

        val row =
            jdbc.sql("SELECT from_stage, to_stage, revision_after FROM changes WHERE app = :app AND kind = 'undo'")
                .param("app", app)
                .query { rs, _ -> listOf(rs.getInt(1), rs.getInt(2), rs.getLong(3)) }
                .single()
        assertEquals(listOf<Any>(0, 0, base + 1), row)
        val proof = jdbc.sql("SELECT proof FROM changes WHERE app = :app AND kind = 'undo'").param("app", app).query(String::class.java).single()
        assertEquals(mapper.readTree("""{"undone_change_id":$retryId}"""), mapper.readTree(proof))
    }

    @Test
    fun `the answer holds the change_id of the new undo row`() {
        val retryId = retriedFlag()

        val result = undo("screen", revisionOf("screen"), retryId)

        assertEquals(200, result.status(), result.text())
        assertEquals(changeIdOf("screen", "undo"), result.json().path("change_id").asLong())
    }

    @Test
    fun `a replay with the same Idempotency-Key answers the same change_id and writes no second row`() {
        val retryId = retriedFlag()
        val base = revisionOf("screen")
        val key = UUID.randomUUID().toString()
        val first = undo("screen", base, retryId, idempotencyKey = key)
        val rowsAfterFirst = count("TRUE")

        val second = undo("screen", base, retryId, idempotencyKey = key)

        assertEquals(200, second.status(), second.text())
        assertEquals(first.json().path("change_id").asLong(), second.json().path("change_id").asLong())
        assertEquals(rowsAfterFirst, count("TRUE"))
    }

    @Test
    fun `an undo with no reason gives REASON_REQUIRED and writes no row`() {
        val retryId = retriedFlag()
        val rowsBefore = count("TRUE")

        val result = request(
            "POST", "/api/v1/apps/$app/flags/screen/undo", PLATFORM,
            """{"base_revision":${revisionOf("screen")},"change_id":$retryId}""", UUID.randomUUID().toString(),
        )

        assertEquals(422, result.status(), result.text())
        assertEquals("REASON_REQUIRED", result.code())
        assertEquals(rowsBefore, count("TRUE"))
    }

    @Test
    fun `a lane-agent undo of a retry answers 200`() {
        val retryId = retriedFlag()

        val result = undo("screen", revisionOf("screen"), retryId, key = LANE)

        assertEquals(200, result.status(), result.text())
    }

    @Test
    fun `a platform-agent undo of a retry answers 200`() {
        val retryId = retriedFlag()

        val result = undo("screen", revisionOf("screen"), retryId, key = PLATFORM)

        assertEquals(200, result.status(), result.text())
    }

    @Test
    fun `an operator undo of a retry answers 200`() {
        val retryId = retriedFlag()

        val result = undo("screen", revisionOf("screen"), retryId, key = OPERATOR)

        assertEquals(200, result.status(), result.text())
    }

    @Test
    fun `a reader undo of a retry gives 403 ROLE_REFUSED and writes no undo row`() {
        val retryId = retriedFlag()

        val result = undo("screen", revisionOf("screen"), retryId, key = READER_KEY)

        assertEquals(403, result.status(), result.text())
        assertEquals("ROLE_REFUSED", result.code())
        assertEquals(0, count("kind = 'undo'"))
    }

    @Test
    fun `refuses an undo with a wrong base_revision, with REVISION_MISMATCH and writes no row`() {
        val retryId = retriedFlag()
        val rowsBefore = count("TRUE")

        val result = undo("screen", revisionOf("screen") + 1, retryId)

        assertEquals(409, result.status(), result.text())
        assertEquals("REVISION_MISMATCH", result.code())
        assertEquals(rowsBefore, count("TRUE"))
    }

    @Test
    fun `an undo of a retry works while hold all stands, when the hold comes after the retry`() {
        val retryId = retriedFlag()
        mirrorChecksIn(standing = true)

        val result = undo("screen", revisionOf("screen"), retryId)

        assertEquals(200, result.status(), result.text())
        assertEquals(1, count("kind = 'undo'"))
    }

    @Test
    fun `an undo of a retry leaves the refuted stage record standing and gives no UNDO_REFUTED`() {
        val retryId = retriedFlag()
        val records = recordRows()

        val result = undo("screen", revisionOf("screen"), retryId)

        assertEquals(200, result.status(), result.text())
        assertEquals(records, recordRows())
    }

    @Test
    fun `a second undo of the retry gives UNDO_NOT_LATEST, because the undo row is now the latest`() {
        val retryId = retriedFlag()
        check(undo("screen", revisionOf("screen"), retryId).status() == 200)

        val result = undo("screen", revisionOf("screen"), retryId)

        assertEquals(409, result.status(), result.text())
        assertEquals("UNDO_NOT_LATEST", result.code())
        assertEquals(1, count("kind = 'undo'"))
    }

    @Test
    fun `an undo of the undo row gives UNDO_OF_UNDO`() {
        val retryId = retriedFlag()
        check(undo("screen", revisionOf("screen"), retryId).status() == 200)

        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "undo"))

        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_OF_UNDO", result.code())
    }

    @Test
    fun `a user named after the retry makes an undo of the retry answer UNDO_NOT_LATEST with the latest_change_id`() {
        val retryId = retriedFlag()
        check(nameUser("screen", "user-a", revisionOf("screen")).status() == 200)

        val result = undo("screen", revisionOf("screen"), retryId)

        assertEquals(409, result.status(), result.text())
        assertEquals("UNDO_NOT_LATEST", result.code())
        assertEquals(changeIdOf("screen", "audience"), result.json().path("detail").path("latest_change_id").asLong())
    }

    @Test
    fun `after an undo, a retry of the same refuted record still gives RETRY_NOT_REFUTED with already_retried`() {
        val retryId = retriedFlag()
        check(undo("screen", revisionOf("screen"), retryId).status() == 200)
        val recordId = jdbc.sql("SELECT id FROM stage_records WHERE app = :app").param("app", app).query(Long::class.java).single()

        val result = retry("screen", revisionOf("screen"))

        assertEquals(422, result.status(), result.text())
        assertEquals("RETRY_NOT_REFUTED", result.code())
        assertEquals(mapper.readTree("""{"stage":0,"problem":"already_retried","record_id":$recordId}"""), result.json().path("detail"))
    }

    @Test
    fun `an undo of a declare names the three kinds that an undo reverts`() {
        declareFlag("screen")

        val result = undo("screen", revisionOf("screen"), changeIdOf("screen", "declare"))

        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_KIND_REFUSED", result.code())
        assertTrue(result.json().path("message").stringValue().contains("an advance, an audience change or a retry"), result.text())
    }
}
