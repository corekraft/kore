package dev.kore.flagger.holds

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import java.time.Duration

@SpringBootTest
class HoldGateTest : ApiTest() {
    @Test
    fun `a standing hold all refuses advance with HOLD_ALL and keeps the stage`() {
        declareFlag("screen")
        mirrorChecksIn(standing = true)

        val result = advance("screen", 1)

        assertEquals(409, result.status())
        assertEquals("HOLD_ALL", result.code())
        assertEquals(0, read("screen").json().path("stage").asInt())
    }

    @Test
    fun `a standing hold all refuses a new audience member with HOLD_ALL`() {
        declareFlag("screen")
        mirrorChecksIn(standing = true)

        val result = nameUser("screen", "user-a", 1)

        assertEquals(409, result.status())
        assertEquals("HOLD_ALL", result.code())
        assertEquals(0, jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single())
        assertEquals(1, read("screen").json().path("revision").asInt())
    }

    @Test
    fun `a standing hold all refuses declare with HOLD_ALL and writes no flag`() {
        mirrorChecksIn(standing = true)

        val result = declareRequest("screen")

        assertEquals(409, result.status())
        assertEquals("HOLD_ALL", result.code())
        assertEquals(0, jdbc.sql("SELECT count(*) FROM flags WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    @Test
    fun `a standing hold all never blocks a return`() {
        declareFlag("screen")
        jdbc.sql("UPDATE flags SET stage = 1, revision = 3 WHERE app = :app").param("app", app).update()
        mirrorChecksIn(standing = true)

        assertEquals(200, returnFlag("screen", 3, 0).status())
    }

    @Test
    fun `a hold check older than 5 minutes gives HOLD_UNKNOWN to advance and to a new audience member`() {
        declareFlag("screen")
        clock.advance(Duration.ofMinutes(6))

        val advanced = advance("screen", 1, record = false)
        val named = nameUser("screen", "user-a", 1)

        assertEquals(503, advanced.status())
        assertEquals("HOLD_UNKNOWN", advanced.code())
        assertEquals(503, named.status())
        assertEquals("HOLD_UNKNOWN", named.code())
        assertEquals(0, read("screen").json().path("stage").asInt())
    }

    @Test
    fun `a missing hold check gives HOLD_UNKNOWN to advance, to a new audience member and to declare`() {
        declareFlag("screen")
        jdbc.sql("DELETE FROM holds").update()

        val advanced = advance("screen", 1, record = false)
        val named = nameUser("screen", "user-a", 1)
        val declared = declareRequest("other")

        listOf(advanced, named, declared).forEach {
            assertEquals(503, it.status())
            assertEquals("HOLD_UNKNOWN", it.code())
        }
    }

    @Test
    fun `a stale hold check never blocks a return`() {
        declareFlag("screen")
        jdbc.sql("UPDATE flags SET stage = 1, revision = 3 WHERE app = :app").param("app", app).update()
        clock.advance(Duration.ofMinutes(6))

        assertEquals(200, returnFlag("screen", 3, 0).status())
    }
}
