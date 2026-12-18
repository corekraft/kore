package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.util.UUID

class ImportRefusalTest : ApiTest() {
    private fun fileFlag(): String = "file-" + UUID.randomUUID().toString().take(8)

    private fun declareFileFlag(flag: String) =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag", PLATFORM,
            """{"kind":"boolean","source":"file","reason":"declare the flag from its present file","owner":"undercurrent-lead","safety_pattern":"feature-flagged","expires_on":"2099-01-01","digest":"sha256:aaa"}""",
            "declare-$flag-file",
        ).also { check(it.status() == 201) { it.text() } }

    private fun importFlag(flag: String, stage: Int, revision: Long = 1): MvcResult =
        request(
            "POST", "/api/v1/apps/$app/flags/$flag/import", PLATFORM,
            """{"base_revision":$revision,"stage":$stage,"reason":"copy the present file value"}""",
            "import-$flag-$stage-$revision-${UUID.randomUUID()}",
        )

    private fun placeHold(flag: String?): MvcResult {
        val scope = if (flag == null) "" else ",\"flag\":\"$flag\""
        return request("POST", "/api/v1/holds", PLATFORM, "{\"app\":\"$app\"$scope,\"reason\":\"the signal went red\"}", UUID.randomUUID().toString())
    }

    private fun releaseHold(id: Long): MvcResult =
        request("DELETE", "/api/v1/holds/$id", OPERATOR, "{\"reason\":\"the signal is green\"}", UUID.randomUUID().toString())

    private fun importRowsOf(flag: String): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND flag = :flag AND kind = 'import'")
            .param("app", app).param("flag", flag).query(Int::class.java).single()

    private fun stageOf(flag: String): Int =
        jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = :flag")
            .param("app", app).param("flag", flag).query(Int::class.java).single()

    @Test
    fun `an import at stage 1 with no hold still works`() {
        val flag = fileFlag()
        declareFileFlag(flag)

        val result = importFlag(flag, 1)

        assertEquals(200, result.status(), result.text())
        assertEquals(1, stageOf(flag))
        assertEquals(1, importRowsOf(flag))
    }

    @Test
    fun `an import at stage 1 works again after the hold ends and writes one import row`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        val holdId = placeHold(flag).json().path("change_id").asLong()
        check(importFlag(flag, 1).code() == "HOLD_FLAG")

        assertEquals(200, releaseHold(holdId).status())
        val result = importFlag(flag, 1)

        assertEquals(200, result.status(), result.text())
        assertEquals(1, stageOf(flag))
        assertEquals(1, importRowsOf(flag))
    }

    @Test
    fun `a flag hold refuses import with HOLD_FLAG and writes no import row`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        check(placeHold(flag).status() == 201)

        val result = importFlag(flag, 1)

        assertEquals(409, result.status(), result.text())
        assertEquals("HOLD_FLAG", result.code())
        assertEquals(0, importRowsOf(flag))
        assertEquals(0, stageOf(flag))
    }

    @Test
    fun `an app hold refuses import with HOLD_APP and writes no import row`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        check(placeHold(null).status() == 201)

        val result = importFlag(flag, 1)

        assertEquals(409, result.status(), result.text())
        assertEquals("HOLD_APP", result.code())
        assertEquals(0, importRowsOf(flag))
        assertEquals(0, stageOf(flag))
    }

    @Test
    fun `a standing hold all refuses import with HOLD_ALL and writes no import row`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        mirrorChecksIn(standing = true)

        val result = importFlag(flag, 1)

        assertEquals(409, result.status(), result.text())
        assertEquals("HOLD_ALL", result.code())
        assertEquals(0, importRowsOf(flag))
        assertEquals(0, stageOf(flag))
    }

    @Test
    fun `a flag hold is reported before the history check of an import`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        check(importFlag(flag, 1).status() == 200)
        check(placeHold(flag).status() == 201)

        val result = importFlag(flag, 0, revision = 2)

        assertEquals("HOLD_FLAG", result.code())
        assertEquals(1, importRowsOf(flag))
        assertEquals(1, stageOf(flag))
    }
}
