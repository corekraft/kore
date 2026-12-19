package dev.kore.flagger.evaluation

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.doThrow
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean
import java.time.Duration
import java.util.UUID

@ExtendWith(OutputCaptureExtension::class)
class EvaluateTest : ApiTest() {
    @MockitoSpyBean
    private lateinit var reader: FlagReader

    private val flag = "f-" + UUID.randomUUID().toString().take(8)

    private fun onForUser(user: String = "user-a") {
        declareFlag(flag, app = EVALUATED_APP)
        passTheStageMinimum()
        check(nameUser(flag, user, 1, app = EVALUATED_APP).status() == 200)
        check(advance(flag, 2, app = EVALUATED_APP).status() == 200)
    }

    private fun answer(result: org.springframework.test.web.servlet.MvcResult) =
        Triple(result.json().path("value").asBoolean(), result.json().path("reason").stringValue(), result.json().path("variant").stringValue())

    @Test
    fun `a flag at stage 0 reads off for everyone`() {
        declareFlag(flag, app = EVALUATED_APP)

        val result = evaluate(flag, "user-a")

        assertEquals(200, result.status())
        assertEquals("""{"key":"$flag","value":false,"reason":"DEFAULT","variant":"off"}""", result.text())
    }

    @Test
    fun `a named user in the audience reads off at stage 0, before any advance`() {
        declareFlag(flag, app = EVALUATED_APP)
        check(nameUser(flag, "user-a", 1, app = EVALUATED_APP).status() == 200)

        val result = evaluate(flag, "user-a")

        assertEquals("""{"key":"$flag","value":false,"reason":"DEFAULT","variant":"off"}""", result.text())
    }

    @Test
    fun `at stage 1 the named user reads on, a second user and an anonymous caller read off`() {
        onForUser()

        val named = evaluate(flag, "user-a")
        assertEquals("""{"key":"$flag","value":true,"reason":"TARGETING_MATCH","variant":"on"}""", named.text())
        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, "user-b")))
        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, null)))
    }

    @Test
    fun `a return to stage 0 turns the flag off for the named user`() {
        onForUser()
        returnFlag(flag, 3, 0, app = EVALUATED_APP)

        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, "user-a")))
    }

    @Test
    fun `the named user reads off after the end time of the audience`() {
        onForUser()
        moveClock(Duration.ofHours(2))

        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, "user-a")))
    }

    @Test
    fun `a flag that is not declared, and a copy that does not serve, give no answer`() {
        declareFlag("copy-$flag", source = "file", app = EVALUATED_APP)

        val unknown = evaluate("nothing-$flag", "user-a")
        val copy = evaluate("copy-$flag", "user-a")

        assertEquals(404, unknown.status())
        assertEquals(
            """{"key":"nothing-$flag","errorCode":"FLAG_NOT_FOUND","errorDetails":"The service holds no serving flag nothing-$flag for this app."}""",
            unknown.text(),
        )
        assertEquals(404, copy.status())
        assertEquals("FLAG_NOT_FOUND", copy.json().path("errorCode").stringValue())
    }

    @Test
    fun `an app reads only its own flags`() {
        onForUser()

        val result = evaluate(flag, "user-a", key = STRANGER_KEY)

        assertEquals(404, result.status())
        assertEquals("FLAG_NOT_FOUND", result.json().path("errorCode").stringValue())
    }

    @Test
    fun `only the app role evaluates`() {
        onForUser()

        assertEquals(listOf(403, 403, 403), listOf(PLATFORM, LANE, OPERATOR).map { evaluate(flag, "user-a", key = it).status() })
        assertEquals(401, request("POST", "/ofrep/v1/evaluate/flags/$flag", null, """{"context":{}}""").status())
    }

    @Test
    fun `a body that is not an evaluation context gives PARSE_ERROR`() {
        val result = request("POST", "/ofrep/v1/evaluate/flags/$flag", APP_KEY, "{")

        assertEquals(400, result.status())
        assertEquals("PARSE_ERROR", result.json().path("errorCode").stringValue())
    }

    @Test
    fun `a failed read keeps the last good answer for 15 minutes and then gives a GENERAL error`() {
        onForUser()
        assertEquals(true, answer(evaluate(flag, "user-a")).first)
        doThrow(IllegalStateException("database is gone")).`when`(reader).snapshot(EVALUATED_APP, flag)

        moveClock(Duration.ofMinutes(14))
        val kept = evaluate(flag, "user-a")
        assertEquals(200, kept.status())
        assertEquals(Triple(true, "STALE", "on"), answer(kept))

        moveClock(Duration.ofMinutes(2))
        val ended = evaluate(flag, "user-a")
        assertEquals(500, ended.status())
        assertEquals("GENERAL", ended.json().path("errorCode").stringValue())
    }

    @Test
    fun `missing data for a flag that was served keeps the last good answer`() {
        onForUser()
        assertEquals(true, answer(evaluate(flag, "user-a")).first)
        doReturn(null).`when`(reader).snapshot(EVALUATED_APP, flag)

        assertEquals(Triple(true, "STALE", "on"), answer(evaluate(flag, "user-a")))
    }

    @Test
    fun `a failed read with no last good answer gives a GENERAL error`() {
        onForUser()
        doThrow(IllegalStateException("database is gone")).`when`(reader).snapshot(EVALUATED_APP, flag)

        val result = evaluate(flag, "user-a")

        assertEquals(500, result.status())
        assertEquals(
            """{"key":"$flag","errorCode":"GENERAL","errorDetails":"The service could not read the state of the flag and holds no last good answer."}""",
            result.text(),
        )
    }

    @Test
    fun `no log line holds the targeting key`(output: CapturedOutput) {
        onForUser("user-secret-77")
        evaluate(flag, "user-secret-77")
        evaluate(flag, "user-secret-78")
        doThrow(IllegalStateException("database is gone")).`when`(reader).snapshot(EVALUATED_APP, flag)
        evaluate(flag, "user-secret-77")

        assertFalse(output.all.contains("user-secret"))
    }
}
