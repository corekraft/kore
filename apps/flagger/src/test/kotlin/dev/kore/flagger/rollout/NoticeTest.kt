package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.time.OffsetDateTime
import java.time.ZoneOffset

class NoticeTest : ApiTest() {
    private fun atStage1(flag: String = "screen") {
        declareFlag(flag)
        passTheStageMinimum()
        check(nameUser(flag, "user-a", 1).status() == 200)
        check(advance(flag, 2).status() == 200)
    }

    private fun refutedRecord(flag: String = "screen", stage: Int = 1, revision: Long = 3): Long {
        val result = postStageRecord(flag, revision, stage = stage, verdict = "refuted")
        check(result.status() == 201) { result.text() }
        return result.json().path("id").asLong()
    }

    private fun returnFlagWithExtra(flag: String, revision: Long, toStage: Int, extra: String, key: String = LANE): MvcResult =
        request(
            "POST", "/api/v1/apps/$app/flags/$flag/return", key,
            """{"base_revision":$revision,"to_stage":$toStage,"reason":"the signal went red"$extra}""",
            "return-$app-$flag-$revision-$toStage-${extra.hashCode()}",
        )

    private fun returnFlagNaming(flag: String, revision: Long, toStage: Int, record: Long): MvcResult =
        returnFlagWithExtra(flag, revision, toStage, extra = ""","stage_record_id":$record""")

    private fun noticesOf(key: String = READER_KEY): MvcResult = request("GET", "/api/v1/apps/$app/return-notices", key)

    private fun noticeIds(): List<Long> {
        val result = noticesOf()
        check(result.status() == 200) { result.text() }
        return result.json().path("notices").toList().map { it.path("record_id").asLong() }
    }

    private fun returnProofs(): List<String?> =
        jdbc.sql("SELECT proof FROM changes WHERE app = :app AND kind = 'return' ORDER BY id")
            .param("app", app)
            .query(String::class.java)
            .list()

    private fun returnRows(): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND kind = 'return'")
            .param("app", app)
            .query(Int::class.java)
            .single()

    private fun insertRefutedRecord(flag: String, recordedAt: OffsetDateTime, digest: String = "sha256:aaa"): Long =
        jdbc.sql(
            """
            INSERT INTO stage_records (app, flag, stage, digest, verdict, treated_users, treated_bad_users, control_users, control_bad_users, source, reference, recorded_at)
            VALUES (:app, :flag, 1, :digest, 'refuted', 1, 1, 1, 0, 'live-run', 'run-0001', :recordedAt)
            RETURNING id
            """.trimIndent(),
        )
            .param("app", app)
            .param("flag", flag)
            .param("digest", digest)
            .param("recordedAt", recordedAt)
            .query(Long::class.java)
            .single()

    @Test
    fun `a return that names a stage record writes its id in proof and closes the notice`() {
        atStage1()
        val record = refutedRecord()
        assertEquals(listOf(record), noticeIds())

        val result = returnFlagNaming("screen", 3, 0, record)

        assertEquals(200, result.status())
        assertEquals(listOf("""{"stage_record_id":$record}"""), returnProofs())
        assertEquals(emptyList<Long>(), noticeIds())
    }

    @Test
    fun `a return with no stage_record_id keeps proof null and closes no notice`() {
        atStage1()
        val record = refutedRecord()

        assertEquals(200, returnFlagWithExtra("screen", 3, 0, extra = "").status())

        assertEquals(listOf<String?>(null), returnProofs())
        assertEquals(listOf(record), noticeIds())
    }

    @Test
    fun `a refuted stage record opens one notice and writes no return row`() {
        atStage1()
        val record = refutedRecord()

        val notices = noticesOf().json().path("notices").toList()

        assertEquals(1, notices.size)
        assertEquals(listOf(record), noticeIds())
        assertEquals("screen", notices.single().path("flag").stringValue())
        assertEquals(1, notices.single().path("stage").asInt())
        assertEquals(0, returnRows())
    }

    @Test
    fun `a later return that names a record closes that record's notice and no other`() {
        atStage1()
        val first = refutedRecord(stage = 1, revision = 3)
        val second = refutedRecord(stage = 2, revision = 4)
        assertEquals(listOf(first, second), noticeIds())

        assertEquals(200, returnFlagNaming("screen", 3, 0, second).status())

        assertEquals(listOf(first), noticeIds())
    }

    @Test
    fun `a stage record with a verdict other than refuted opens no notice`() {
        atStage1()
        val inconclusive = postStageRecord("screen", 3, stage = 1, verdict = "inconclusive")
        check(inconclusive.status() == 201) { inconclusive.text() }

        assertEquals(emptyList<Long>(), noticeIds())
    }

    @Test
    fun `a stage_record_id that names no stage record of the flag is refused with FIELD_INVALID and writes no row`() {
        atStage1()
        declareFlag("other")
        val otherFlagRecord = refutedRecord(flag = "other", stage = 0, revision = 1)

        val result = returnFlagNaming("screen", 3, 0, otherFlagRecord)

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(0, returnRows())
    }

    @Test
    fun `a stage_record_id that is not a whole number is refused with FIELD_INVALID and writes no row`() {
        atStage1()
        refutedRecord()

        val result = returnFlagWithExtra("screen", 3, 0, extra = ""","stage_record_id":"12"""")


        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(0, returnRows())
    }

    @Test
    fun `a refuted record of an older digest still opens a notice`() {
        atStage1()
        insertRefutedRecord("screen", OffsetDateTime.now(ZoneOffset.UTC), digest = "sha256:old")

        assertEquals(1, noticeIds().size)
    }

    @Test
    fun `notices are listed by opened_at and then by record_id`() {
        atStage1()
        val earlier = insertRefutedRecord("screen", OffsetDateTime.parse("2026-12-18T10:00:00Z"))
        val tieSecond = insertRefutedRecord("screen", OffsetDateTime.parse("2026-12-19T09:00:00Z"))
        val tieFirst = insertRefutedRecord("screen", OffsetDateTime.parse("2026-12-19T09:00:00Z"))

        assertEquals(listOf(earlier, tieSecond, tieFirst), noticeIds())
    }

    @Test
    fun `a return that names a record goes through under hold all and closes the notice`() {
        atStage1()
        val record = refutedRecord()
        mirrorChecksIn(standing = true)

        assertEquals(200, returnFlagNaming("screen", 3, 0, record).status())
        assertEquals(emptyList<Long>(), noticeIds())
    }

    @Test
    fun `the four read roles read the notices and an app key is refused with ROLE_REFUSED`() {
        atStage1()
        refutedRecord()

        assertEquals(
            listOf(200, 200, 200, 200),
            listOf(PLATFORM, LANE, OPERATOR, READER_KEY).map { noticesOf(it).status() },
        )
        val refused = noticesOf(APP_KEY)
        assertEquals(403, refused.status())
        assertEquals("ROLE_REFUSED", refused.code())
    }
}
