package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class StageRecordGuardTest : ApiTest() {
    private fun stage() =
        jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = 'screen'").param("app", app).query(Int::class.java).single()

    private fun advanceThenReturn() {
        declareFlag("screen")
        passTheStageMinimum()
        check(nameUser("screen", "user-a", 1).status() == 200)
        check(postStageRecord("screen", 2).status() == 201)
        check(advance("screen", 2, record = false).status() == 200)
        check(returnFlag("screen", 3, 0).status() == 200)
    }

    @Test
    fun `an advance counts a record posted right after declare, even when a user is named after it`() {
        declareFlag("screen")
        check(postStageRecord("screen", 1).status() == 201)
        passTheStageMinimum()
        check(nameUser("screen", "user-a", 1).status() == 200)

        assertEquals(200, advance("screen", 2, record = false).status())
    }

    @Test
    fun `a record posted before a return does not count`() {
        advanceThenReturn()

        val result = advance("screen", 4, record = false)

        assertEquals(422, result.status())
        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals("no_record", result.json().path("detail").path("problem").stringValue())
        assertEquals(0, stage())
    }

    @Test
    fun `a record posted after the return counts`() {
        advanceThenReturn()
        check(postStageRecord("screen", 4).status() == 201)

        val result = advance("screen", 4, record = false)

        assertEquals(422, result.status())
        assertEquals("STAGE_TOO_SHORT", result.code())
    }

    @Test
    fun `a stage 0 record posted at stage 1 does not count after the return`() {
        declareFlag("screen")
        passTheStageMinimum()
        check(nameUser("screen", "user-a", 1).status() == 200)
        check(postStageRecord("screen", 2).status() == 201)
        check(advance("screen", 2, record = false).status() == 200)
        check(postStageRecord("screen", 3).status() == 201)
        check(returnFlag("screen", 3, 0).status() == 200)

        val result = advance("screen", 4, record = false)

        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals("no_record", result.json().path("detail").path("problem").stringValue())
    }

    @Test
    fun `after the return, a refuted record gives verdict_not_confirmed`() {
        advanceThenReturn()
        check(postStageRecord("screen", 4, verdict = "refuted").status() == 201)

        val result = advance("screen", 4, record = false)

        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals("verdict_not_confirmed", result.json().path("detail").path("problem").stringValue())
    }
}
