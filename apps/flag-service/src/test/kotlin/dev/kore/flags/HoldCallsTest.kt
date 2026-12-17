package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.util.UUID

class HoldCallsTest : ApiTest() {
    private fun placeHold(flag: String?, key: String = PLATFORM, reason: String = "the signal went red"): MvcResult {
        val scope = if (flag == null) "" else ",\"flag\":\"$flag\""
        return request("POST", "/api/v1/holds", key, "{\"app\":\"$app\"$scope,\"reason\":\"$reason\"}", UUID.randomUUID().toString())
    }

    private fun release(id: Long, key: String = OPERATOR, reason: String = "the signal is green"): MvcResult =
        request("DELETE", "/api/v1/holds/$id", key, "{\"reason\":\"$reason\"}", UUID.randomUUID().toString())

    private fun holdIdOf(result: MvcResult): Long = result.json().path("change_id").asLong()

    private fun rowOf(kind: String): List<String?> =
        jdbc.sql("SELECT actor, role, reason, flag FROM changes WHERE app = :app AND kind = :kind")
            .param("app", app)
            .param("kind", kind)
            .query { rs, _ -> listOf(rs.getString("actor"), rs.getString("role"), rs.getString("reason"), rs.getString("flag")) }
            .single()

    @Test
    fun `a platform-agent releases a hold that a lane-agent placed`() {
        declareFlag("screen")
        val id = holdIdOf(placeHold(flag = "screen", key = LANE))

        assertEquals(200, release(id, key = PLATFORM).status())
    }

    @Test
    fun `a platform-agent releases a hold that a platform-agent placed`() {
        declareFlag("screen")
        val id = holdIdOf(placeHold(flag = "screen", key = PLATFORM))

        assertEquals(200, release(id, key = PLATFORM).status())
    }

    @Test
    fun `a platform-agent is refused the release of an operator's hold with ROLE_REFUSED`() {
        declareFlag("screen")
        val id = holdIdOf(placeHold(flag = "screen", key = OPERATOR))

        val result = release(id, key = PLATFORM)

        assertEquals(403, result.status())
        assertEquals("ROLE_REFUSED", result.code())
    }

    @Test
    fun `a lane-agent releases a hold that a lane-agent placed`() {
        declareFlag("screen")
        val id = holdIdOf(placeHold(flag = "screen", key = LANE))

        assertEquals(200, release(id, key = LANE).status())
    }

    @Test
    fun `a lane-agent is refused the release of a hold that a platform-agent placed with ROLE_REFUSED`() {
        declareFlag("screen")
        val id = holdIdOf(placeHold(flag = "screen", key = PLATFORM))

        val result = release(id, key = LANE)

        assertEquals(403, result.status())
        assertEquals("ROLE_REFUSED", result.code())
    }

    @Test
    fun `an operator releases a hold that a platform-agent placed`() {
        declareFlag("screen")
        val id = holdIdOf(placeHold(flag = "screen", key = PLATFORM))

        assertEquals(200, release(id, key = OPERATOR).status())
    }

    @Test
    fun `the reader, the app and the hold-mirror are refused the release with ROLE_REFUSED`() {
        declareFlag("screen")
        val id = holdIdOf(placeHold(flag = "screen", key = PLATFORM))

        for (key in listOf(READER_KEY, APP_KEY, HOLD_MIRROR)) {
            val result = release(id, key = key)
            assertEquals(403, result.status())
            assertEquals("ROLE_REFUSED", result.code())
        }
    }

    @Test
    fun `the reader, the app and the hold-mirror are refused a hold with ROLE_REFUSED`() {
        declareFlag("screen")

        for (key in listOf(READER_KEY, APP_KEY, HOLD_MIRROR)) {
            val result = placeHold(flag = "screen", key = key)
            assertEquals(403, result.status())
            assertEquals("ROLE_REFUSED", result.code())
        }
    }

    @Test
    fun `a hold writes a row of kind hold with who, when and why`() {
        declareFlag("screen")

        placeHold(flag = "screen", key = LANE, reason = "the signal went red")

        assertEquals(listOf("lane-agent-test", "lane-agent", "the signal went red", "screen"), rowOf("hold"))
    }

    @Test
    fun `an app hold writes the star in the column flag`() {
        placeHold(flag = null, key = PLATFORM, reason = "the app is in an incident")

        assertEquals(listOf("platform-agent-test", "platform-agent", "the app is in an incident", "*"), rowOf("hold"))
    }

    @Test
    fun `a release writes a row of kind release with who, when and why`() {
        declareFlag("screen")
        val id = holdIdOf(placeHold(flag = "screen", key = PLATFORM))

        release(id, key = OPERATOR, reason = "the signal is green")

        assertEquals(listOf("operator-test", "operator", "the signal is green", "screen"), rowOf("release"))
    }

    @Test
    fun `the answer of a hold names the caller and its reason`() {
        declareFlag("screen")

        val answer = placeHold(flag = "screen", key = LANE, reason = "the signal went red").json()

        assertEquals("lane-agent-test", answer.path("placed_by").stringValue())
        assertEquals("the signal went red", answer.path("reason").stringValue())
    }

    @Test
    fun `a hold on an undeclared flag is refused with FLAG_NOT_FOUND`() {
        val result = placeHold(flag = "missing")

        assertEquals(404, result.status())
        assertEquals("FLAG_NOT_FOUND", result.code())
    }

    @Test
    fun `a release of an unknown hold is refused with HOLD_NOT_FOUND`() {
        val result = release(999_999_999L)

        assertEquals(404, result.status())
        assertEquals("HOLD_NOT_FOUND", result.code())
    }

    @Test
    fun `a released hold cannot be released again`() {
        declareFlag("screen")
        val id = holdIdOf(placeHold(flag = "screen", key = PLATFORM))
        assertEquals(200, release(id, key = PLATFORM).status())

        val again = release(id, key = PLATFORM)

        assertEquals(404, again.status())
        assertEquals("HOLD_NOT_FOUND", again.code())
    }
}
