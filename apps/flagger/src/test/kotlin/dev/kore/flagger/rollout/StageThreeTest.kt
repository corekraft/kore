package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.util.UUID

class StageThreeTest : ApiTest() {
    private fun stage(flag: String = "screen") =
        jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).query(Int::class.java).single()

    private fun MvcResult.message(): String = json().path("message").stringValue("")

    private fun stageThreeNextStep() =
        "Keep the flag at stage 3. Read the flag with GET /api/v1/apps/$app/flags/screen to see its stage."

    private fun later() = clock.instant().plusSeconds(3600).toString()

    private fun nameGroup(flag: String, revision: Long): MvcResult =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"name the beta group","group":"beta","members":[{"user":"user-a","ends_at":"${later()}"}]}""",
            "group-${UUID.randomUUID()}",
        )

    private fun setPercentage(flag: String, revision: Long, percentage: Int): MvcResult =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"set the share of the test","percentage":$percentage}""",
            "percentage-${UUID.randomUUID()}",
        )

    private fun recordedAdvance(flag: String, revision: Long, stage: Int): MvcResult {
        check(postStageRecord(flag, revision, stage = stage).status() == 201)
        return advance(flag, revision, record = false)
    }

    private fun atStageOne(flag: String = "screen"): Long {
        declareFlag(flag)
        passTheStageMinimum()
        check(nameUser(flag, "user-a", 1).status() == 200)
        val result = advance(flag, 2)
        check(result.status() == 200) { result.text() }
        return result.json().path("revision").asLong()
    }

    private fun atStageTwo(flag: String = "screen"): Long {
        val one = atStageOne(flag)
        passTheStageMinimum()
        val grouped = nameGroup(flag, one)
        check(grouped.status() == 200) { grouped.text() }
        val result = recordedAdvance(flag, grouped.json().path("revision").asLong(), stage = 1)
        check(result.status() == 200) { result.text() }
        return result.json().path("revision").asLong()
    }

    private fun atStageThree(flag: String = "screen"): Long {
        val two = atStageTwo(flag)
        passTheStageMinimum()
        val percentage = setPercentage(flag, two, 10)
        check(percentage.status() == 200) { percentage.text() }
        val result = recordedAdvance(flag, percentage.json().path("revision").asLong(), stage = 2)
        check(result.status() == 200) { result.text() }
        return result.json().path("revision").asLong()
    }

    @Test
    fun `advance from stage 1 to 2 works with a confirmed stage 1 record and a stored group`() {
        val one = atStageOne()
        passTheStageMinimum()
        val grouped = nameGroup("screen", one)
        check(grouped.status() == 200) { grouped.text() }

        val result = recordedAdvance("screen", grouped.json().path("revision").asLong(), stage = 1)

        assertEquals(200, result.status(), result.text())
        assertEquals(2, stage())
    }

    @Test
    fun `advance from stage 1 to 2 gives AUDIENCE_INCOMPLETE with no stored group`() {
        val one = atStageOne()
        passTheStageMinimum()

        val result = recordedAdvance("screen", one, stage = 1)

        assertEquals(422, result.status(), result.text())
        assertEquals("AUDIENCE_INCOMPLETE", result.code())
        assertEquals(1, stage())
    }

    @Test
    fun `advance from stage 2 to 3 works with a confirmed stage 2 record and a stored percentage`() {
        val two = atStageTwo()
        passTheStageMinimum()
        val percentage = setPercentage("screen", two, 10)
        check(percentage.status() == 200) { percentage.text() }

        val result = recordedAdvance("screen", percentage.json().path("revision").asLong(), stage = 2)

        assertEquals(200, result.status(), result.text())
        assertEquals(3, stage())
    }

    @Test
    fun `advance from stage 3 gives AUDIENCE_INCOMPLETE and not STAGE_NOT_NEXT when a live group is stored, and the flag stays at stage 3`() {
        val three = atStageThree()
        passTheStageMinimum()
        val grouped = nameGroup("screen", three)
        check(grouped.status() == 200) { grouped.text() }

        val result = recordedAdvance("screen", grouped.json().path("revision").asLong(), stage = 3)

        assertEquals(422, result.status(), result.text())
        assertEquals("AUDIENCE_INCOMPLETE", result.code())
        assertEquals("needs_statistical_check", result.json().path("detail").path("problem").stringValue())
        assertTrue(result.message().endsWith(stageThreeNextStep()), result.message())
        assertEquals(3, stage())
    }

    @Test
    fun `advance from stage 3 gives AUDIENCE_INCOMPLETE and not STAGE_NOT_NEXT when no live audience is stored, and the flag stays at stage 3`() {
        val three = atStageThree()
        passTheStageMinimum()

        val result = recordedAdvance("screen", three, stage = 3)

        assertEquals(422, result.status(), result.text())
        assertEquals("AUDIENCE_INCOMPLETE", result.code())
        assertEquals("needs_statistical_check", result.json().path("detail").path("problem").stringValue())
        assertTrue(result.message().endsWith(stageThreeNextStep()), result.message())
        assertEquals(3, stage())
    }

    @Test
    fun `a call from stage 3 that names to_stage 5 gives STAGE_NOT_NEXT`() {
        val three = atStageThree()
        check(postStageRecord("screen", three, stage = 3).status() == 201)

        val result = advance("screen", three, record = false, extra = ",\"to_stage\":5")

        assertEquals(422, result.status(), result.text())
        assertEquals("STAGE_NOT_NEXT", result.code())
        assertEquals(3, stage())
    }
}
