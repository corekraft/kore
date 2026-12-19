package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiException
import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.flags.FlagService
import dev.kore.flagger.flags.FlagState
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import java.time.LocalDate

class StageRecordRefusalTest : ApiTest() {
    private fun post(
        flag: String = "screen",
        stage: Int = 0,
        digest: String = "sha256:aaa",
    ) = request(
        "POST", "/api/v1/apps/$app/flags/$flag/stage-records", PLATFORM,
        """{"stage":$stage,"digest":"$digest","verdict":"confirmed","treated_users":40,"treated_bad_users":0,"control_users":38,"control_bad_users":1,"source":"live-run","reference":"run-0001","reason":"stage record of the control group","evaluation_errors":[]}""",
        "refusal-$app-$flag-$stage-$digest",
    )

    private fun storedRecordCount() =
        jdbc.sql("SELECT count(*) FROM stage_records WHERE app = :app").param("app", app).query(Int::class.java).single()

    private fun stageRecordChangeCount() =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND kind = 'stage-record'").param("app", app).query(Int::class.java).single()

    @Test
    fun `a record with a stage the flag does not have is refused with STAGE_RECORD_REFUSED and reason STAGE_WRONG, and stores nothing`() {
        declareFlag("screen")

        val result = post(stage = FlagService.MAX_STAGE + 1)

        assertEquals(422, result.status(), result.text())
        assertEquals("STAGE_RECORD_REFUSED", result.code())
        assertEquals("STAGE_WRONG", result.json().path("detail").path("reason").stringValue())
        assertEquals(0, storedRecordCount())
        assertEquals(0, stageRecordChangeCount())
    }

    @Test
    fun `a record with a digest that is not the digest of the flag is refused with STAGE_RECORD_REFUSED and reason DIGEST_WRONG, and stores nothing`() {
        declareFlag("screen", digest = "sha256:aaa")

        val result = post(digest = "sha256:bbb")

        assertEquals(422, result.status(), result.text())
        assertEquals("STAGE_RECORD_REFUSED", result.code())
        assertEquals("DIGEST_WRONG", result.json().path("detail").path("reason").stringValue())
        assertEquals(0, storedRecordCount())
        assertEquals(0, stageRecordChangeCount())
    }

    @Test
    fun `a record with a wrong stage and a wrong digest is refused for the stage first`() {
        declareFlag("screen")

        val result = post(stage = FlagService.MAX_STAGE + 1, digest = "sha256:bbb")

        assertEquals("STAGE_WRONG", result.json().path("detail").path("reason").stringValue())
    }

    @Test
    fun `a refused record leaves the records stored before it as they were`() {
        declareFlag("screen")
        assertEquals(201, post(stage = 0).status())

        val result = post(stage = FlagService.MAX_STAGE + 1)

        assertEquals("STAGE_RECORD_REFUSED", result.code())
        assertEquals(1, storedRecordCount())
    }
}

class StageRecordCheckTest {
    private val flag =
        FlagState(
            app = "app", flag = "screen", kind = "staged", source = "service", owner = "undercurrent-lead",
            safetyPattern = "dark-launch", expiresOn = LocalDate.of(2099, 1, 1), digest = "sha256:aaa",
            stage = 0, revision = 1, stageClockStartsAt = null,
        )

    private fun record(stage: Int = 0, digest: String = "sha256:aaa") =
        StageRecord(
            app = "app", flag = "screen", stage = stage, digest = digest, verdict = "confirmed",
            source = "live-run", reference = "run-0001",
            treatedUsers = 40, treatedBadUsers = 0, controlUsers = 38, controlBadUsers = 1,
        )

    @Test
    fun `accepts a record for stage 0 and for the last stage of this version when its digest is the digest of the flag`() {
        record(stage = 0).refuseAgainst(flag)
        record(stage = FlagService.MAX_STAGE).refuseAgainst(flag)
    }

    @Test
    fun `refuses a stage above the last stage of this version with reason STAGE_WRONG`() {
        val error = assertThrows(ApiException::class.java) { record(stage = FlagService.MAX_STAGE + 1).refuseAgainst(flag) }

        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, error.status)
        assertEquals("STAGE_RECORD_REFUSED", error.code)
        assertEquals("STAGE_WRONG", error.detail["reason"])
        assertEquals(true, error.message.orEmpty().startsWith("The flag app/screen has no stage ${FlagService.MAX_STAGE + 1}."), error.message)
    }

    @Test
    fun `refuses a digest other than the digest of the flag with reason DIGEST_WRONG`() {
        val error = assertThrows(ApiException::class.java) { record(digest = "sha256:bbb").refuseAgainst(flag) }

        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, error.status)
        assertEquals("STAGE_RECORD_REFUSED", error.code)
        assertEquals("DIGEST_WRONG", error.detail["reason"])
    }
}
