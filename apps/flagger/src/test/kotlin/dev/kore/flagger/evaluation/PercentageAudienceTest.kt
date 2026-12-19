package dev.kore.flagger.evaluation

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.flags.FlagStore
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.web.servlet.MvcResult
import java.util.UUID

class PercentageAudienceTest : ApiTest() {
    @Autowired
    private lateinit var flagStore: FlagStore

    private fun declareWithMaximum(flag: String, maximumField: String = ""): MvcResult =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag", PLATFORM,
            """{"kind":"staged","source":"service","reason":"declare the flag from the release manifest","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01","digest":"sha256:aaa"$maximumField}""",
            "declare-${UUID.randomUUID()}",
        )

    private fun audience(flag: String, revision: Long, fields: String): MvcResult =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"set the share of the test",$fields}""",
            "audience-${UUID.randomUUID()}",
        )

    private fun storedMaximum(flag: String): Int =
        jdbc.sql("SELECT max_percentage FROM flags WHERE app = :app AND flag = :flag")
            .param("app", app).param("flag", flag).query(Int::class.java).single()

    private fun storedPercentage(flag: String): Int? =
        jdbc.sql("SELECT percentage FROM flags WHERE app = :app AND flag = :flag")
            .param("app", app).param("flag", flag).query { rs, _ -> rs.getObject(1) as Int? }.list().single()

    private fun audienceRows(): Int =
        jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single()

    @Test
    fun `declare with no maximum stores 100 as the maximum of the flag`() {
        val result = declareWithMaximum("screen")

        assertEquals(201, result.status())
        assertEquals(100, storedMaximum("screen"))
    }

    @Test
    fun `declare stores the maximum it is given`() {
        val result = declareWithMaximum("screen", ""","max_percentage":40""")

        assertEquals(201, result.status())
        assertEquals(40, storedMaximum("screen"))
    }

    @Test
    fun `declare refuses a maximum outside 1 to 100 with FIELD_INVALID and declares no flag`() {
        listOf("0", "101").forEach { value ->
            val result = declareWithMaximum("screen", ""","max_percentage":$value""")

            assertEquals(400, result.status())
            assertEquals("FIELD_INVALID", result.code())
        }
        assertEquals(0, jdbc.sql("SELECT count(*) FROM flags WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    @Test
    fun `a percentage of 0 gives FIELD_INVALID and stores nothing`() {
        declareWithMaximum("screen", ""","max_percentage":40""")

        val result = audience("screen", 1, "\"percentage\":0")

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertNull(storedPercentage("screen"))
        assertEquals(1, read("screen").json().path("revision").asInt())
    }

    @Test
    fun `a percentage above the maximum gives FIELD_INVALID and stores nothing`() {
        declareWithMaximum("screen", ""","max_percentage":40""")

        val result = audience("screen", 1, "\"percentage\":41")

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertNull(storedPercentage("screen"))
        assertEquals(1, read("screen").json().path("revision").asInt())
    }

    @Test
    fun `a percentage at or under the maximum is stored, and each call moves the revision`() {
        declareWithMaximum("screen", ""","max_percentage":40""")

        val atMaximum = audience("screen", 1, "\"percentage\":40")
        val under = audience("screen", 2, "\"percentage\":25")

        assertEquals(200, atMaximum.status())
        assertEquals(200, under.status())
        assertEquals(25, storedPercentage("screen"))
        assertEquals(3, under.json().path("revision").asInt())
    }

    @Test
    fun `a percentage sent with a named user is refused with FIELD_INVALID and changes nothing`() {
        declareWithMaximum("screen", ""","max_percentage":40""")

        val result = audience("screen", 1, "\"percentage\":10,\"user\":\"user-a\",\"ends_at\":\"${clock.instant().plusSeconds(3600)}\"")

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertNull(storedPercentage("screen"))
        assertEquals(0, audienceRows())
    }

    @Test
    fun `the store refuses a percentage above the stored maximum and keeps the stored percentage`() {
        declareWithMaximum("screen", ""","max_percentage":40""")
        jdbc.sql("UPDATE flags SET percentage = 40 WHERE app = :app").param("app", app).update()

        assertThrows(IllegalArgumentException::class.java) { flagStore.setPercentage(app, "screen", 41) }

        assertEquals(40, storedPercentage("screen"))
    }
}
