package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test

class ReadFlagTest : ApiTest() {
    @Test
    fun `read returns the state, the revision, the clock start and the read lag`() {
        declareFlag("screen")

        val result = read("screen")
        val clockStarts = result.json().path("clock_starts_at").stringValue()

        assertEquals(200, result.status())
        assertNotNull(clockStarts)
        assertEquals(
            """{"app":"$app","flag":"screen","kind":"staged","source":"service","stage":0,"revision":1,"digest":"sha256:aaa","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01","clock_starts_at":"$clockStarts","read_lag_seconds":30}""",
            result.text(),
        )
    }

    @Test
    fun `read of a flag that is not declared gives 404 FLAG_NOT_FOUND`() {
        val result = read("nothing")

        assertEquals(404, result.status())
        assertEquals(
            """{"code":"FLAG_NOT_FOUND","message":"The flag $app/nothing is not declared. Declare it with PUT /api/v1/apps/$app/flags/nothing.","retry":false,"detail":{"app":"$app","flag":"nothing"}}""",
            result.text(),
        )
    }

    @Test
    fun `the platform agent, the lane agent and the operator read, and an app key does not`() {
        declareFlag("screen")

        assertEquals(listOf(200, 200, 200), listOf(PLATFORM, LANE, OPERATOR).map { read("screen", it).status() })
        assertEquals(403, read("screen", APP_KEY).status())
        assertEquals(401, request("GET", "/api/v1/apps/$app/flags/screen", null).status())
    }
}
