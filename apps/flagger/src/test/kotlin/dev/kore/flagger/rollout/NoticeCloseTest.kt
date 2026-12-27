package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.time.OffsetDateTime
import java.util.UUID

class NoticeCloseTest : ApiTest() {
    private val flag = "screen"

    private fun atStageOne() {
        declareFlag(flag)
        passTheStageMinimum()
        check(nameUser(flag, "user-a", 1).status() == 200)
        check(advance(flag, 2).status() == 200)
    }

    private fun refutedRecord(revision: Long = 1, stage: Int = 0): Long {
        val result = postStageRecord(flag, revision, stage = stage, verdict = "refuted")
        check(result.status() == 201) { result.text() }
        return result.json().path("id").asLong()
    }

    private fun insertRefutedRecord(recordedAt: OffsetDateTime, digest: String = "sha256:aaa"): Long =
        jdbc.sql(
            """
            INSERT INTO stage_records (app, flag, stage, digest, verdict, treated_users, treated_bad_users, control_users, control_bad_users, source, reference, recorded_at)
            VALUES (:app, :flag, 0, :digest, 'refuted', 1, 1, 1, 0, 'live-run', 'run-0001', :recordedAt)
            RETURNING id
            """.trimIndent(),
        )
            .param("app", app)
            .param("flag", flag)
            .param("digest", digest)
            .param("recordedAt", recordedAt)
            .query(Long::class.java)
            .single()

    private fun retry(revision: Long): MvcResult =
        request(
            "POST", "/api/v1/apps/$app/flags/$flag/retry", LANE,
            """{"base_revision":$revision,"reason":"the fix is in the next run"}""",
            UUID.randomUUID().toString(),
        )

    private fun returnTo(toStage: Int, record: Long? = null): MvcResult {
        val naming = record?.let { ""","stage_record_id":$it""" }.orEmpty()
        return request(
            "POST", "/api/v1/apps/$app/flags/$flag/return", LANE,
            """{"base_revision":${revisionOf()},"to_stage":$toStage,"reason":"the signal went red"$naming}""",
            UUID.randomUUID().toString(),
        )
    }

    private fun undo(changeId: Long, revision: Long, key: String = PLATFORM, extra: String = ""): MvcResult =
        request(
            "POST", "/api/v1/apps/$app/flags/$flag/undo", key,
            """{"base_revision":$revision,"change_id":$changeId,"reason":"the change went to the wrong run"$extra}""",
            UUID.randomUUID().toString(),
        )

    private fun noticeIds(): Set<Long> {
        val result = request("GET", "/api/v1/apps/$app/return-notices", READER_KEY)
        check(result.status() == 200) { result.text() }
        return result.json().path("notices").toList().map { it.path("record_id").asLong() }.toSet()
    }

    private fun revisionOf(): Long = read(flag).json().path("revision").asLong()

    private fun changeIdOf(kind: String): Long =
        jdbc.sql("SELECT max(id) FROM changes WHERE app = :app AND kind = :kind")
            .param("app", app)
            .param("kind", kind)
            .query(Long::class.java)
            .single()

    private fun undoRows(): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND kind = 'undo'")
            .param("app", app)
            .query(Int::class.java)
            .single()

    private fun latestUndoProof(): String? =
        jdbc.sql("SELECT proof FROM changes WHERE app = :app AND kind = 'undo' ORDER BY id DESC LIMIT 1")
            .param("app", app)
            .query(String::class.java)
            .list()
            .single()

    @Test
    fun `a retry of a refuted record closes the notice of that record`() {
        declareFlag(flag)
        val record = refutedRecord()
        assertEquals(setOf(record), noticeIds())

        val result = retry(revisionOf())

        assertEquals(200, result.status(), result.text())
        assertEquals(emptySet<Long>(), noticeIds())
    }

    @Test
    fun `an undo of a retry reopens the notice that the retry closed`() {
        declareFlag(flag)
        val record = refutedRecord()
        check(retry(revisionOf()).status() == 200)
        assertEquals(emptySet<Long>(), noticeIds())

        val result = undo(changeIdOf("retry"), revisionOf())

        assertEquals(200, result.status(), result.text())
        assertEquals(setOf(record), noticeIds())
    }

    @Test
    fun `an undo with stage_record_id closes that notice, and its proof holds the undone change and the record`() {
        declareFlag(flag)
        val open = insertRefutedRecord(OffsetDateTime.parse("2026-12-18T10:00:00Z"))
        val retried = refutedRecord()
        check(retry(revisionOf()).status() == 200)
        val retryId = changeIdOf("retry")
        assertEquals(setOf(open), noticeIds())

        val result = undo(retryId, revisionOf(), extra = ""","stage_record_id":$open""")

        assertEquals(200, result.status(), result.text())
        assertEquals(setOf(retried), noticeIds())
        assertEquals(
            mapper.readTree("""{"undone_change_id":$retryId,"stage_record_id":$open}"""),
            mapper.readTree(requireNotNull(latestUndoProof())),
        )
    }

    @Test
    fun `an undo without stage_record_id closes no notice and keeps its proof as before`() {
        declareFlag(flag)
        val open = insertRefutedRecord(OffsetDateTime.parse("2026-12-18T10:00:00Z"))
        val retried = refutedRecord()
        check(retry(revisionOf()).status() == 200)
        val retryId = changeIdOf("retry")

        val result = undo(retryId, revisionOf())

        assertEquals(200, result.status(), result.text())
        assertEquals(setOf(open, retried), noticeIds())
        assertEquals(mapper.readTree("""{"undone_change_id":$retryId}"""), mapper.readTree(requireNotNull(latestUndoProof())))
    }

    @Test
    fun `an undo of a return that named the record reopens the notice of that record`() {
        atStageOne()
        val record = refutedRecord(revision = 3)
        mirrorChecksIn(standing = true)
        check(returnTo(0, record).status() == 200)
        assertEquals(emptySet<Long>(), noticeIds())

        val result = undo(changeIdOf("return"), revisionOf(), key = LANE)

        assertEquals(200, result.status(), result.text())
        assertEquals(setOf(record), noticeIds())
    }

    @Test
    fun `an undo of a return with stage_record_id gives FIELD_INVALID, writes no row and leaves the notice open`() {
        atStageOne()
        val record = refutedRecord(revision = 3)
        mirrorChecksIn(standing = true)
        check(returnTo(0).status() == 200)
        val returnId = changeIdOf("return")

        val result = undo(returnId, revisionOf(), key = LANE, extra = ""","stage_record_id":$record""")

        assertEquals(400, result.status(), result.text())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(0, undoRows())
        assertEquals(returnId, changeIdOf("return"))
        assertEquals(setOf(record), noticeIds())
    }

    @Test
    fun `a stage_record_id that names no stage record of the flag gives FIELD_INVALID and writes no row`() {
        declareFlag(flag)
        declareFlag("other")
        refutedRecord()
        check(retry(revisionOf()).status() == 200)
        val otherFlagRecord = postStageRecord("other", 1, stage = 0, verdict = "refuted").json().path("id").asLong()

        val result = undo(changeIdOf("retry"), revisionOf(), extra = ""","stage_record_id":$otherFlagRecord""")

        assertEquals(400, result.status(), result.text())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(0, undoRows())
        assertEquals(setOf(otherFlagRecord), noticeIds())
    }

    @Test
    fun `a stage_record_id that is not a whole number gives FIELD_INVALID and writes no row`() {
        declareFlag(flag)
        refutedRecord()
        check(retry(revisionOf()).status() == 200)

        val result = undo(changeIdOf("retry"), revisionOf(), extra = ""","stage_record_id":"12"""")

        assertEquals(400, result.status(), result.text())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(0, undoRows())
    }
}
