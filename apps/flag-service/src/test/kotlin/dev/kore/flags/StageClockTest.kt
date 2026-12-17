package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.OffsetDateTime

class StageClockTest : ApiTest() {
    private fun stage(flag: String = "screen") =
        jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).query(Int::class.java).single()

    private fun clockStart(flag: String = "screen") = OffsetDateTime.parse(read(flag).json().path("clock_starts_at").stringValue()).toInstant()

    @Test
    fun `a read shows the stage clock 30 seconds after the declare time`() {
        declareFlag("screen")
        val declaredAt =
            jdbc.sql("SELECT at FROM changes WHERE app = :app AND kind = 'declare'").param("app", app)
                .query { rs, _ -> rs.getObject("at", OffsetDateTime::class.java) }.single()

        assertEquals(declaredAt.plusSeconds(30).toInstant(), clockStart())
    }

    @Test
    fun `an advance 23 hours after the stage clock starts is refused with STAGE_TOO_SHORT`() {
        declareFlag("screen")
        clock.advance(Duration.ofHours(23))
        nameUser("screen", "user-a", 1)

        val result = advance("screen", 2)

        assertEquals(422, result.status())
        assertEquals("STAGE_TOO_SHORT", result.code())
        assertEquals(0, stage())
    }

    @Test
    fun `the refusal names the time the stage may advance`() {
        declareFlag("screen")
        clock.advance(Duration.ofHours(23))
        nameUser("screen", "user-a", 1)

        val result = advance("screen", 2)

        assertEquals(clockStart().plus(Duration.ofHours(24)), OffsetDateTime.parse(result.json().path("detail").path("earliest_advance_at").stringValue()).toInstant())
    }

    @Test
    fun `an advance 24 hours after the stage clock starts passes the stage clock rule`() {
        declareFlag("screen")
        passTheStageMinimum()
        nameUser("screen", "user-a", 1)

        assertEquals(200, advance("screen", 2).status())
        assertEquals(1, stage())
    }

    @Test
    fun `24 hours after declare is still refused, since the 24 hours count from the stage clock`() {
        declareFlag("screen")
        clock.advance(Duration.ofHours(24))
        nameUser("screen", "user-a", 1)

        assertEquals("STAGE_TOO_SHORT", advance("screen", 2).code())
    }

    @Test
    fun `STAGE_TOO_SHORT comes after SOURCE_REFUSED and before AUDIENCE_INCOMPLETE`() {
        declareFlag("screen")

        assertEquals("SOURCE_REFUSED", advance("screen", 1, proof = """{"source":"unit-test","reference":"r","digest":"sha256:aaa"}""").code())
        assertEquals("STAGE_TOO_SHORT", advance("screen", 1).code())
        passTheStageMinimum()
        assertEquals("AUDIENCE_INCOMPLETE", advance("screen", 1).code())
    }

    @Test
    fun `a stage whose clock never started is refused with STAGE_TOO_SHORT`() {
        declareFlag("screen")
        jdbc.sql("UPDATE flags SET stage_clock_starts_at = NULL WHERE app = :app AND flag = 'screen'").param("app", app).update()
        passTheStageMinimum()
        nameUser("screen", "user-a", 1)

        assertEquals("STAGE_TOO_SHORT", advance("screen", 2).code())
    }
}
