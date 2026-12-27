package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ListTest : ApiTest() {
    private fun list(key: String = OPERATOR, app: String = this.app) = request("GET", "/api/v1/apps/$app/flags", key)

    @Test
    fun `list shows the revision and the clock start of each flag of one app, and no flag of another app`() {
        val other = "$app-other"
        declareFlag("screen")
        declareFlag("tray")
        declareFlag("pump", app = other)
        passTheStageMinimum()
        check(nameUser("screen", "user-a", 1).status() == 200)
        check(advance("screen", 2).status() == 200)

        val result = list()
        val flags = result.json().path("flags").toList()

        assertEquals(200, result.status())
        assertEquals(
            listOf(listOf("screen", 3, true), listOf("tray", 1, true)),
            flags.map { listOf(it.path("flag").stringValue(), it.path("revision").asInt(), !it.path("clock_starts_at").isNull) },
        )
        assertEquals(false, result.text().contains("pump"))
    }

    @Test
    fun `list of an app with no flags answers an empty list`() {
        val result = list()

        assertEquals(200, result.status())
        assertEquals("""{"app":"$app","flags":[]}""", result.text())
    }

    @Test
    fun `the platform agent, the lane agent and the operator list, and an app key does not`() {
        declareFlag("screen")

        assertEquals(listOf(200, 200, 200), listOf(PLATFORM, LANE, OPERATOR).map { list(it).status() })
        assertEquals(403, list(APP_KEY).status())
        assertEquals("ROLE_REFUSED", list(APP_KEY).code())
        assertEquals(401, request("GET", "/api/v1/apps/$app/flags", null).status())
    }
}
