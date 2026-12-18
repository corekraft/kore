package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.time.Duration
import java.time.OffsetDateTime

class AdvanceTest : ApiTest() {
    private fun ready(flag: String = "screen") {
        declareFlag(flag)
        passTheStageMinimum()
        check(nameUser(flag, "user-a", 1).status() == 200)
    }

    private fun stage(flag: String = "screen") =
        jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).query(Int::class.java).single()

    private fun changes(kind: String) =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND kind = :kind").param("app", app).param("kind", kind).query(Int::class.java).single()

    private fun changeId(kind: String) =
        jdbc.sql("SELECT id FROM changes WHERE app = :app AND kind = :kind").param("app", app).param("kind", kind).query(Long::class.java).single()

    private fun recordId() =
        jdbc.sql("SELECT id FROM stage_records WHERE app = :app").param("app", app).query(Long::class.java).single()

    private fun problemOf(result: MvcResult) = result.json().path("detail").path("problem").stringValue("")

    @Test
    fun `the answer of advance holds the change_id of its changes row`() {
        ready()

        val result = advance("screen", 2)

        assertEquals(changeId("advance"), result.json().path("change_id").asLong())
    }

    @Test
    fun `a replay of the same Idempotency-Key answers with the same change_id`() {
        ready()
        val first = advance("screen", 2)
        val second = advance("screen", 2)

        assertEquals(changeId("advance"), first.json().path("change_id").asLong())
        assertEquals(first.json().path("change_id").asLong(), second.json().path("change_id").asLong())
    }

    @Test
    fun `advance with a live-run record moves the flag to stage 1 and writes who, when, why and the change`() {
        ready()
        val before = clock.instant()

        val result = advance("screen", 2)

        assertEquals(200, result.status())
        assertEquals(1, result.json().path("stage").asInt())
        assertEquals(3, result.json().path("revision").asInt())
        val start = OffsetDateTime.parse(result.json().path("clock_starts_at").stringValue()).toInstant()
        assertTrue(Duration.between(before, start).seconds in 29..31)
        assertEquals(30, result.json().path("read_lag_seconds").asInt())
        val row =
            jdbc.sql("SELECT actor, role, reason, from_stage, to_stage, audience_count, kind FROM changes WHERE app = :app AND kind = 'advance'")
                .param("app", app)
                .query { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4), rs.getInt(5), rs.getInt(6), rs.getString(7)) }
                .single()
        assertEquals(listOf("platform-agent-test", "platform-agent", "stage 1 proof is green", 0, 1, 1, "advance"), row)
    }

    @Test
    fun `the advance row holds the source, the reference, the digest and the record_id of the record it read`() {
        ready()

        advance("screen", 2)

        val proof = jdbc.sql("SELECT proof FROM changes WHERE app = :app AND kind = 'advance'").param("app", app).query(String::class.java).single()
        assertEquals(
            mapper.readTree("""{"source":"live-run","reference":"run-0001","digest":"sha256:aaa","record_id":${recordId()}}"""),
            mapper.readTree(proof),
        )
    }

    @Test
    fun `an owner-waiver record counts as proof for stage 1`() {
        ready()

        assertEquals(200, advance("screen", 2, source = "owner-waiver").status())
    }

    @Test
    fun `a record with the source platform-window is refused with SOURCE_REFUSED`() {
        ready()

        assertEquals("SOURCE_REFUSED", advance("screen", 2, source = "platform-window").code())
        assertEquals(0, stage())
    }

    @Test
    fun `a leftover proof field in the body changes nothing`() {
        ready()

        assertEquals(200, advance("screen", 2, extra = ",\"proof\":{\"source\":\"unit-test\",\"reference\":\"r\",\"digest\":\"x\"}").status())
    }

    @Test
    fun `the same key and body replay the advance and write no second change`() {
        ready()
        val first = advance("screen", 2)
        val second = advance("screen", 2)

        assertEquals(first.text(), second.text())
        assertEquals("true", second.response.getHeader("Idempotent-Replayed"))
        assertEquals(1, changes("advance"))
    }

    @Test
    fun `an advance with no stage record is refused with no_record and the flag stays at stage 0`() {
        ready()

        val result = advance("screen", 2, record = false)

        assertEquals(422, result.status())
        assertEquals(
            """{"code":"NO_CONFIRMED_RECORD","message":"The flag $app/screen has no confirmed stage record for stage 0 and the digest sha256:aaa. Post a confirmed stage record for the current stage with POST /api/v1/apps/$app/flags/screen/stage-records, then send the call again. A record counts only when you post it after the last change of the stage, so post a new record after a return.","retry":false,"detail":{"stage":0,"problem":"no_record"}}""",
            result.text(),
        )
        assertEquals(0, stage())
        assertEquals(0, changes("advance"))
    }

    @Test
    fun `a record of another digest does not count`() {
        ready()
        check(postStageRecord("screen", 2).status() == 201)
        jdbc.sql("UPDATE flags SET digest = 'sha256:other' WHERE app = :app AND flag = 'screen'").param("app", app).update()

        val result = advance("screen", 2, record = false)

        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals("no_record", problemOf(result))
    }

    @Test
    fun `a newer refuted record after an older confirmed one gives verdict_not_confirmed`() {
        ready()
        check(postStageRecord("screen", 2).status() == 201)
        check(postStageRecord("screen", 2, verdict = "refuted").status() == 201)

        val result = advance("screen", 2, record = false)

        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals(mapper.readTree("""{"stage":0,"problem":"verdict_not_confirmed","verdict":"refuted"}"""), result.json().path("detail"))
        assertEquals(0, stage())
    }

    @Test
    fun `a confirmed record of stage 1 does not count for an advance from stage 0`() {
        ready()
        check(postStageRecord("screen", 2, stage = 1).status() == 201)

        assertEquals("no_record", problemOf(advance("screen", 2, record = false)))
    }

    @Test
    fun `each refusal code of advance shows by itself`() {
        ready()
        declareFlag("copy", source = "file")
        declareFlag("noaudience")
        passTheStageMinimum()
        val cases =
            listOf(
                Triple("role", advance("screen", 2, key = LANE), "ROLE_REFUSED" to 403),
                Triple("operator", advance("screen", 2, key = OPERATOR), "ROLE_REFUSED" to 403),
                Triple("unknown flag", advance("missing", 1), "FLAG_NOT_FOUND" to 404),
                Triple("copy", advance("copy", 1), "SOURCE_IS_FILE" to 422),
                Triple("revision", advance("screen", 9), "REVISION_MISMATCH" to 409),
                Triple("not next", advance("screen", 2, extra = ",\"to_stage\":2"), "STAGE_NOT_NEXT" to 422),
                Triple("source", advance("screen", 2, source = "platform-window"), "SOURCE_REFUSED" to 422),
                Triple("audience", advance("noaudience", 1), "AUDIENCE_INCOMPLETE" to 422),
            )
        cases.forEach { (name, result, expected) ->
            assertEquals(expected, result.code() to result.status(), name)
            assertNotEquals(200, result.status(), name)
        }
        assertEquals(0, stage())
    }

    @Test
    fun `refusals come in the order of the ADR`() {
        declareFlag("noaudience")
        passTheStageMinimum()

        assertEquals("REVISION_MISMATCH", advance("noaudience", 9, record = false).code())
        assertEquals("NO_CONFIRMED_RECORD", advance("noaudience", 1, record = false).code())
        assertEquals("SOURCE_REFUSED", advance("noaudience", 1, source = "platform-window").code())
        assertEquals("AUDIENCE_INCOMPLETE", advance("noaudience", 1).code())
    }

    @Test
    fun `a flag past its expiry is refused`() {
        ready()
        moveClock(Duration.ofDays(365 * 80L))

        assertEquals("FLAG_EXPIRED", advance("screen", 2).code())
    }

    @Test
    fun `an audience whose end time has passed counts as missing`() {
        ready()
        moveClock(Duration.ofHours(2))

        assertEquals("AUDIENCE_INCOMPLETE", advance("screen", 2).code())
    }

    @Test
    fun `a call from stage 1 that names to_stage 3 skips stage 2 and gives STAGE_NOT_NEXT`() {
        ready()
        advance("screen", 2)

        val result = advance("screen", 3, extra = ",\"to_stage\":3")

        assertEquals(422, result.status())
        assertEquals("STAGE_NOT_NEXT", result.code())
        assertEquals(1, stage())
    }
}
