package dev.kore.flagger.changes

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class HistoryTest : ApiTest() {
    private fun history(flag: String, key: String = OPERATOR, app: String = this.app) =
        request("GET", "/api/v1/apps/$app/flags/$flag/history", key)

    @Test
    fun `history shows a declare, an audience change, a stage record, an advance and a return, in order, and holds no subject`() {
        declareFlag("screen")
        passTheStageMinimum()
        check(nameUser("screen", "user-a", 1).status() == 200)
        check(advance("screen", 2).status() == 200)
        check(returnFlag("screen", 3, 0).status() == 200)

        val result = history("screen")
        val rows = result.json().toList()

        assertEquals(200, result.status())
        assertEquals(
            listOf(
                listOf("declare", "platform-agent-test", "platform-agent", "declare the flag from the release manifest", null, 0),
                listOf("audience", "platform-agent-test", "platform-agent", "name the user of the first proof", 0, 0),
                listOf("stage-record", "platform-agent-test", "platform-agent", "stage 0 record for the advance", null, 0),
                listOf("advance", "platform-agent-test", "platform-agent", "stage 1 proof is green", 0, 1),
                listOf("return", "lane-agent-test", "lane-agent", "the signal went red", 1, 0),
            ),
            rows.map {
                listOf(
                    it.path("kind").stringValue(), it.path("actor").stringValue(), it.path("role").stringValue(),
                    it.path("reason").stringValue(), it.path("from_stage").let { stage -> if (stage.isNull) null else stage.asInt() },
                    it.path("to_stage").asInt(),
                )
            },
        )
        val proof = rows[3].path("proof")
        assertEquals(listOf("live-run", "run-0001", "sha256:aaa"), listOf(proof.path("source").stringValue(), proof.path("reference").stringValue(), proof.path("digest").stringValue()))
        assertTrue(proof.path("record_id").isNumber)
        assertEquals(null, rows[0].path("proof").stringValue())
        assertFalse(result.text().contains("user-a"))
    }

    @Test
    fun `history of a flag that is not declared gives 404 FLAG_NOT_FOUND`() {
        val result = history("nothing")

        assertEquals(404, result.status())
        assertEquals(
            """{"code":"FLAG_NOT_FOUND","message":"The flag $app/nothing is not declared. Declare it with PUT /api/v1/apps/$app/flags/nothing.","retry":false,"detail":{"app":"$app","flag":"nothing"}}""",
            result.text(),
        )
    }

    @Test
    fun `the platform agent, the lane agent and the operator read the history, and an app key does not`() {
        declareFlag("screen")

        assertEquals(listOf(200, 200, 200), listOf(PLATFORM, LANE, OPERATOR).map { history("screen", it).status() })
        assertEquals(403, history("screen", APP_KEY).status())
        assertEquals("ROLE_REFUSED", history("screen", APP_KEY).code())
        assertEquals(401, request("GET", "/api/v1/apps/$app/flags/screen/history", null).status())
    }
}
