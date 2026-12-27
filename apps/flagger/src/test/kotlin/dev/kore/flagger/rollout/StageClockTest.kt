package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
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
    fun `an advance right after declare passes with a confirmed stage record`() {
        declareFlag("screen")
        nameUser("screen", "user-a", 1)

        assertEquals(200, advance("screen", 2).status())
        assertEquals(1, stage())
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
    fun `SOURCE_REFUSED comes before AUDIENCE_INCOMPLETE`() {
        declareFlag("screen")

        assertEquals("SOURCE_REFUSED", advance("screen", 1, source = "platform-window").code())
        passTheStageMinimum()
        assertEquals("AUDIENCE_INCOMPLETE", advance("screen", 1).code())
    }
}
