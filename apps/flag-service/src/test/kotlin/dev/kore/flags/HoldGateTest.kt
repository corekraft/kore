package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest

@SpringBootTest(properties = ["flag-service.hold-gate=closed"])
class HoldGateTest : ApiTest() {
    @Test
    fun `while the hold state is unknown an advance is refused with HOLD_UNKNOWN`() {
        declareFlag("screen")

        val result = advance("screen", 1)

        assertEquals(503, result.status())
        assertEquals("HOLD_UNKNOWN", result.code())
        assertEquals(0, read("screen").json().path("stage").asInt())
    }

    @Test
    fun `an unknown hold state never blocks a return`() {
        declareFlag("screen")
        jdbc.sql("UPDATE flags SET stage = 1, revision = 3 WHERE app = :app").param("app", app).update()

        assertEquals(200, returnFlag("screen", 3, 0).status())
    }

    @Test
    fun `naming a user raises exposure, so it needs a known hold state`() {
        declareFlag("screen")

        val result = nameUser("screen", "user-a", 1)

        assertEquals(503, result.status())
        assertEquals("HOLD_UNKNOWN", result.code())
        assertEquals(0, jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single())
        assertEquals(1, read("screen").json().path("revision").asInt())
    }
}
