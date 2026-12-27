package dev.kore.flagger.changes

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.util.UUID

class LaneNameTest : ApiTest() {
    private fun placeHoldWithLane(lane: String?, key: String = LANE) =
        request(
            "POST", "/api/v1/holds", key,
            "{\"app\":\"$app\",\"reason\":\"the signal went red\"" + (lane?.let { ",\"lane\":\"$it\"" } ?: "") + "}",
            UUID.randomUUID().toString(),
        )

    private fun laneOfHold(): String? =
        jdbc.sql("SELECT lane FROM changes WHERE app = :app AND kind = 'hold'")
            .param("app", app)
            .query { rs, _ -> rs.getString("lane") }
            .list()
            .single()

    private fun roleOfHold(): String =
        jdbc.sql("SELECT role FROM changes WHERE app = :app AND kind = 'hold'")
            .param("app", app)
            .query(String::class.java)
            .single()

    @Test
    fun `the service stores the lane name as stated and answers it back`() {
        val result = placeHoldWithLane("Lane 7 / Screen Team")

        assertEquals(201, result.status())
        assertEquals("Lane 7 / Screen Team", result.json().path("lane").stringValue())
        assertEquals("Lane 7 / Screen Team", laneOfHold())
    }

    @Test
    fun `a lane name that names a role grants no right`() {
        val hold = placeHoldWithLane("platform-agent")

        assertEquals(201, hold.status())
        assertEquals("lane-agent", roleOfHold())

        val declare = request(
            "PUT", "/api/v1/apps/$app/flags/screen", LANE,
            """{"kind":"staged","source":"service","reason":"declare the flag","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01","digest":"sha256:aaa","lane":"platform-agent"}""",
            "declare-lane-$app",
        )

        assertEquals(403, declare.status())
        assertEquals("ROLE_REFUSED", declare.code())
    }

    @Test
    fun `a hold with no lane name stores no lane and answers no lane key`() {
        val result = placeHoldWithLane(null)

        assertEquals(201, result.status())
        assertFalse(result.json().has("lane"))
        assertNull(laneOfHold())
    }

    @Test
    fun `refuses a blank lane name with FIELD_INVALID that says to leave the field out`() {
        val result = placeHoldWithLane("   ")

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(
            "The field \"lane\" is empty. Send the lane name, or leave the field out.",
            result.json().path("message").stringValue(),
        )
    }
}
