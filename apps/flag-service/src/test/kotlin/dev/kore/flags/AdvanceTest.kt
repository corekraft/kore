package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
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
    fun `advance with live-run proof moves the flag to stage 1 and writes who, when, why and the proof`() {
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
            jdbc.sql("SELECT actor, role, reason, proof, from_stage, to_stage, audience_count, kind FROM changes WHERE app = :app AND kind = 'advance'")
                .param("app", app)
                .query { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getInt(5), rs.getInt(6), rs.getInt(7), rs.getString(8)) }
                .single()
        assertEquals(
            listOf("platform-agent-test", "platform-agent", "stage 1 proof is green", LIVE_RUN, 0, 1, 1, "advance"),
            row,
        )
    }

    @Test
    fun `an owner-waiver counts as proof for stage 1`() {
        ready()

        assertEquals(200, advance("screen", 2, proof = """{"source":"owner-waiver","reference":"issue-1923","digest":"sha256:aaa"}""").status())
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
    fun `an advance without proof is refused with an actionable error and the flag stays at stage 0`() {
        ready()

        val result = advance("screen", 2, proof = "")

        assertEquals(422, result.status())
        assertEquals(
            """{"code":"NO_CONFIRMED_RECORD","message":"An advance to stage 1 needs the field \"proof\" with source, reference and digest. Post the live-run or owner-waiver proof and send the call again.","retry":false,"detail":{"stage":1,"problem":"proof_incomplete"}}""",
            result.text(),
        )
        assertEquals(0, stage())
        assertEquals(0, changes("advance"))
    }

    @Test
    fun `proof that is not complete is refused as missing`() {
        ready()

        assertEquals("NO_CONFIRMED_RECORD", advance("screen", 2, proof = """{"source":"live-run","digest":"sha256:aaa"}""").code())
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
                Triple("not next", advance("screen", 2, extra = ""","to_stage":2"""), "STAGE_NOT_NEXT" to 422),
                Triple("source", advance("screen", 2, proof = """{"source":"unit-test","reference":"r","digest":"sha256:aaa"}"""), "SOURCE_REFUSED" to 422),
                Triple("digest", advance("screen", 2, proof = """{"source":"live-run","reference":"r","digest":"sha256:other"}"""), "NO_CONFIRMED_RECORD" to 422),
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

        assertEquals("REVISION_MISMATCH", advance("noaudience", 9, proof = "").code())
        assertEquals("NO_CONFIRMED_RECORD", advance("noaudience", 1, proof = "").code())
        assertEquals("NO_CONFIRMED_RECORD", advance("noaudience", 1, proof = """{"source":"unit-test","reference":"r","digest":"x"}""").code())
        assertEquals("SOURCE_REFUSED", advance("noaudience", 1, proof = """{"source":"unit-test","reference":"r","digest":"sha256:aaa"}""").code())
        assertEquals("AUDIENCE_INCOMPLETE", advance("noaudience", 1).code())
    }

    @Test
    fun `a flag past its expiry is refused`() {
        ready()
        clock.advance(Duration.ofDays(365 * 80L))

        assertEquals("FLAG_EXPIRED", advance("screen", 2).code())
    }

    @Test
    fun `an audience whose end time has passed counts as missing`() {
        ready()
        clock.advance(Duration.ofHours(2))

        assertEquals("AUDIENCE_INCOMPLETE", advance("screen", 2).code())
    }

    @Test
    fun `stage 2 is not built in the skeleton, so a flag at stage 1 refuses to advance`() {
        ready()
        advance("screen", 2)

        val result = advance("screen", 3)

        assertEquals(422, result.status())
        assertEquals("STAGE_NOT_NEXT", result.code())
    }
}
