package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ReturnTest : ApiTest() {
    private fun atStage1(flag: String = "screen") {
        declareFlag(flag)
        passTheStageMinimum()
        check(nameUser(flag, "user-a", 1).status() == 200)
        check(advance(flag, 2).status() == 200)
    }

    private fun changeId(kind: String) =
        jdbc.sql("SELECT id FROM changes WHERE app = :app AND kind = :kind").param("app", app).param("kind", kind).query(Long::class.java).single()

    @Test
    fun `the answer of return holds the change_id of its changes row`() {
        atStage1()

        val result = returnFlag("screen", 3, 0)

        assertEquals(changeId("return"), result.json().path("change_id").asLong())
    }

    @Test
    fun `a replay of the same Idempotency-Key answers with the same change_id`() {
        atStage1()
        val first = returnFlag("screen", 3, 0)
        val second = returnFlag("screen", 3, 0)

        assertEquals(changeId("return"), first.json().path("change_id").asLong())
        assertEquals(first.json().path("change_id").asLong(), second.json().path("change_id").asLong())
    }

    @Test
    fun `return to stage 0 turns the flag off and writes a row with a reason and no proof`() {
        atStage1()

        val result = returnFlag("screen", 3, 0)

        assertEquals(200, result.status())
        assertEquals(0, result.json().path("stage").asInt())
        assertEquals(4, result.json().path("revision").asInt())
        assertEquals(null, result.json().path("clock_starts_at").stringValue())
        val row =
            jdbc.sql("SELECT actor, role, reason, proof, from_stage, to_stage FROM changes WHERE app = :app AND kind = 'return'")
                .param("app", app)
                .query { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getInt(5), rs.getInt(6)) }
                .single()
        assertEquals(listOf("lane-agent-test", "lane-agent", "the signal went red", null, 1, 0), row)
    }

    @Test
    fun `the platform agent, the lane agent and the operator return, and an app key does not`() {
        atStage1("a")
        atStage1("b")
        atStage1("c")
        atStage1("d")

        assertEquals(200, returnFlag("a", 3, 0, key = PLATFORM).status())
        assertEquals(200, returnFlag("b", 3, 0, key = LANE).status())
        assertEquals(200, returnFlag("c", 3, 0, key = OPERATOR).status())
        assertEquals(403, returnFlag("d", 3, 0, key = APP_KEY).status())
    }

    @Test
    fun `a to_stage that is not below the current stage is refused with RETURN_NOT_BACK`() {
        declareFlag("off")
        atStage1("on")

        val atZero = returnFlag("off", 1, 0)
        val same = returnFlag("on", 3, 1)
        val above = returnFlag("on", 3, 2)

        assertEquals(listOf(422, 422, 422), listOf(atZero.status(), same.status(), above.status()))
        assertEquals(listOf("RETURN_NOT_BACK", "RETURN_NOT_BACK", "RETURN_NOT_BACK"), listOf(atZero.code(), same.code(), above.code()))
        assertEquals(
            """{"code":"RETURN_NOT_BACK","message":"A return goes to a stage below the current stage 1. The call asked for stage 1.","retry":false,"detail":{"stage":1,"to_stage":1}}""",
            same.text(),
        )
        assertEquals(1, read("on").json().path("stage").asInt())
    }

    @Test
    fun `a return needs a reason`() {
        atStage1()

        val blank = returnFlag("screen", 3, 0, reason = " ")

        assertEquals(422, blank.status())
        assertEquals("REASON_REQUIRED", blank.code())
        assertEquals(1, read("screen").json().path("stage").asInt())
    }

    @Test
    fun `a return with a stale revision is refused`() {
        atStage1()

        assertEquals("REVISION_MISMATCH", returnFlag("screen", 1, 0).code())
    }

    @Test
    fun `a return of a flag that is not declared gives 404`() {
        assertEquals(404, returnFlag("nothing", 1, 0).status())
    }

    @Test
    fun `a return needs no proof and works after the flag expired`() {
        atStage1()
        moveClock(java.time.Duration.ofDays(365 * 80L))

        assertEquals(200, returnFlag("screen", 3, 0).status())
    }
}
