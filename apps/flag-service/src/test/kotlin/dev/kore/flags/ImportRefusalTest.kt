package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.util.UUID

class ImportRefusalTest : ApiTest() {
    private fun fileFlag(): String = "file-" + UUID.randomUUID().toString().take(8)

    private fun declareFileFlag(flag: String) =
        request(
            "PUT", "/api/v1/apps/$EVALUATED_APP/flags/$flag", PLATFORM,
            """{"kind":"boolean","source":"file","reason":"declare the flag from its present file","owner":"undercurrent-lead","safety_pattern":"feature-flagged","expires_on":"2099-01-01","digest":"sha256:aaa"}""",
            "declare-$flag-file",
        ).also { check(it.status() == 201) { it.text() } }

    private fun importFlag(flag: String, stage: Int): MvcResult =
        request(
            "POST", "/api/v1/apps/$EVALUATED_APP/flags/$flag/import", PLATFORM,
            """{"base_revision":1,"stage":$stage,"reason":"copy the present file value"}""",
            "import-$flag-$stage-${UUID.randomUUID()}",
        )

    private fun placeHold(flag: String?): MvcResult {
        val scope = if (flag == null) "" else ",\"flag\":\"$flag\""
        return request("POST", "/api/v1/holds", PLATFORM, "{\"app\":\"$EVALUATED_APP\"$scope,\"reason\":\"the signal went red\"}", UUID.randomUUID().toString())
    }

    private fun importRowsOf(flag: String): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND flag = :flag AND kind = 'import'")
            .param("app", EVALUATED_APP).param("flag", flag).query(Int::class.java).single()

    private fun stageOf(flag: String): Int =
        jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = :flag")
            .param("app", EVALUATED_APP).param("flag", flag).query(Int::class.java).single()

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
    fun `a flag hold is reported before a missing record for an import above stage 1`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        check(placeHold(flag).status() == 201)

        assertEquals("HOLD_FLAG", importFlag(flag, 2).code())
    }

    @Test
    fun `an import above stage 1 with no confirmed record gives NO_CONFIRMED_RECORD and writes no import row`() {
        val flag = fileFlag()
        declareFileFlag(flag)

        val result = importFlag(flag, 2)

        assertEquals(422, result.status(), result.text())
        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals(0, importRowsOf(flag))
        assertEquals(0, stageOf(flag))
    }

    @Test
    fun `an import above stage 1 whose record for that stage is refuted gives NO_CONFIRMED_RECORD`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        check(postStageRecord(flag, 1, stage = 2, verdict = "refuted", app = EVALUATED_APP).status() == 201)

        val result = importFlag(flag, 2)

        assertEquals(422, result.status(), result.text())
        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals(0, importRowsOf(flag))
    }

    @Test
    fun `a confirmed record of stage 1 does not stand in for an import at stage 2`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        check(postStageRecord(flag, 1, stage = 1, app = EVALUATED_APP).status() == 201)

        assertEquals("NO_CONFIRMED_RECORD", importFlag(flag, 2).code())
    }

    @Test
    fun `an import above stage 1 with a confirmed record for that stage stores that stage`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        check(postStageRecord(flag, 1, stage = 2, app = EVALUATED_APP).status() == 201)

        val result = importFlag(flag, 2)

        assertEquals(200, result.status(), result.text())
        assertEquals(2, stageOf(flag))
        assertEquals(1, importRowsOf(flag))
    }
}
