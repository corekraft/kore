package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiException
import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.flags.FlagState
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import tools.jackson.databind.json.JsonMapper
import java.time.LocalDate

class StageRecordVerdictTest {
    private val treatedError = EvaluationError(AudienceGroup.TREATED, EvaluationErrorKind.PROVIDER_FATAL)

    private val flag =
        FlagState(
            app = "app", flag = "screen", kind = "staged", source = "service", owner = "undercurrent-lead",
            safetyPattern = "dark-launch", expiresOn = LocalDate.of(2099, 1, 1), digest = "sha256:aaa",
            stage = 0, revision = 1, stageClockStartsAt = null,
        )

    private fun record(verdict: String = "confirmed", treatedUsers: Int = 40, errors: List<EvaluationError> = emptyList()) =
        StageRecord(
            app = "app", flag = "screen", stage = 1, digest = "sha256:aaa", verdict = verdict,
            source = "live-run", reference = "run-0001",
            treatedUsers = treatedUsers, treatedBadUsers = 0, controlUsers = 38, controlBadUsers = 1,
            evaluationErrors = errors,
        )

    @Test
    fun `the ceiling is refuted for a record with an evaluation error on a treated user, of any kind`() {
        EvaluationErrorKind.entries.forEach { kind ->
            assertEquals("refuted", record(errors = listOf(EvaluationError(AudienceGroup.TREATED, kind))).ceiling(), "kind $kind")
        }
    }

    @Test
    fun `the ceiling is inconclusive for a record with no treated user`() {
        assertEquals("inconclusive", record(treatedUsers = 0).ceiling())
    }

    @Test
    fun `the ceiling is confirmed for a clean record`() {
        assertEquals("confirmed", record().ceiling())
    }

    @Test
    fun `the ceiling stays confirmed when only a control user has an evaluation error`() {
        val controlError = EvaluationError(AudienceGroup.CONTROL, EvaluationErrorKind.PARSE_ERROR)

        assertEquals("confirmed", record(errors = listOf(controlError)).ceiling())
    }

    @Test
    fun `refuses a verdict more favourable than the ceiling with reason VERDICT_DIFFERS, and names the verdict and the ceiling`() {
        val error = assertThrows(ApiException::class.java) {
            record(verdict = "confirmed", errors = listOf(treatedError)).refuseAgainst(flag)
        }

        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, error.status)
        assertEquals("STAGE_RECORD_REFUSED", error.code)
        assertEquals(
            mapOf("reason" to "VERDICT_DIFFERS", "verdict" to "confirmed", "ceiling" to "refuted", "sample_ratio" to "not applicable"),
            error.detail,
        )
    }

    @Test
    fun `accepts a verdict as strict as the ceiling and a verdict stricter than it`() {
        record(verdict = "refuted", errors = listOf(treatedError)).refuseAgainst(flag)
        record(verdict = "inconclusive", treatedUsers = 0).refuseAgainst(flag)
        record(verdict = "confirmed").refuseAgainst(flag)
        record(verdict = "inconclusive").refuseAgainst(flag)
    }
}

class StageRecordEvaluationErrorsTest {
    private val mapper = JsonMapper.builder().build()

    private fun parse(evaluationErrors: String?): StageRecord {
        val field = evaluationErrors?.let { ",\"evaluation_errors\":$it" }.orEmpty()
        val body =
            mapper.readTree(
                "{\"stage\":1,\"digest\":\"sha256:aaa\",\"verdict\":\"refuted\",\"treated_users\":40,\"treated_bad_users\":0," +
                    "\"control_users\":38,\"control_bad_users\":1,\"source\":\"live-run\",\"reference\":\"run-0001\"$field}",
            )
        return StageRecord.from("app", "screen", body)
    }

    @Test
    fun `refuses an absent evaluation_errors field with FIELD_INVALID and names the empty list`() {
        val error = assertThrows(ApiException::class.java) { parse(null) }

        assertEquals("FIELD_INVALID", error.code)
        assertEquals(HttpStatus.BAD_REQUEST, error.status)
        assertEquals(
            "The field \"evaluation_errors\" is required. Send [] when the caller reports no evaluation errors.",
            error.message,
        )
    }

    @Test
    fun `reads an empty evaluation_errors list as no evaluation errors`() {
        assertEquals(emptyList<EvaluationError>(), parse("[]").evaluationErrors)
    }

    @Test
    fun `reads the group and the kind of each evaluation error`() {
        val errors = parse("[{\"group\":\"treated\",\"kind\":\"provider_fatal\"},{\"group\":\"control\",\"kind\":\"flag_not_found\"}]").evaluationErrors

        assertEquals(
            listOf(
                EvaluationError(AudienceGroup.TREATED, EvaluationErrorKind.PROVIDER_FATAL),
                EvaluationError(AudienceGroup.CONTROL, EvaluationErrorKind.FLAG_NOT_FOUND),
            ),
            errors,
        )
    }

    @Test
    fun `refuses a malformed evaluation_errors field with FIELD_INVALID`() {
        listOf(
            "\"treated\"",
            "null",
            "{\"group\":\"treated\",\"kind\":\"parse_error\"}",
            "[\"treated\"]",
            "[{\"kind\":\"parse_error\"}]",
            "[{\"group\":\"both\",\"kind\":\"parse_error\"}]",
            "[{\"group\":\"treated\"}]",
            "[{\"group\":\"treated\",\"kind\":\"timeout\"}]",
        ).forEach { raw ->
            val error = assertThrows(ApiException::class.java) { parse(raw) }

            assertEquals("FIELD_INVALID", error.code, raw)
            assertEquals(HttpStatus.BAD_REQUEST, error.status, raw)
        }
    }
}

class StageRecordVerdictApiTest : ApiTest() {
    private val treatedError = "[{\"group\":\"treated\",\"kind\":\"provider_fatal\"}]"
    private val controlError = "[{\"group\":\"control\",\"kind\":\"parse_error\"}]"
    private val order = listOf("refuted", "inconclusive", "confirmed")

    private fun record(verdict: String, treatedUsers: Int = 40, errors: String? = "[]"): String {
        val field = errors?.let { ",\"evaluation_errors\":$it" }.orEmpty()
        return "{\"stage\":1,\"digest\":\"sha256:aaa\",\"verdict\":\"$verdict\",\"treated_users\":$treatedUsers,\"treated_bad_users\":0," +
            "\"control_users\":38,\"control_bad_users\":1,\"source\":\"live-run\",\"reference\":\"run-0001\"," +
            "\"reason\":\"stage record of the verdict test\"$field}"
    }

    private fun post(flag: String, body: String) =
        request("POST", "/api/v1/apps/$app/flags/$flag/stage-records", PLATFORM, body, "verdict-$app-$flag-${System.nanoTime()}")

    private fun storedCount(flag: String): Int =
        jdbc.sql("SELECT count(*) FROM stage_records WHERE app = :app AND flag = :flag")
            .param("app", app).param("flag", flag).query(Int::class.java).single()

    private fun storedStageRecordChangeCount(flag: String): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND flag = :flag AND kind = 'stage-record'")
            .param("app", app).param("flag", flag).query(Int::class.java).single()

    @Test
    fun `a treated evaluation error with verdict confirmed or inconclusive is refused with VERDICT_DIFFERS and stores nothing`() {
        declareFlag("screen")

        listOf("confirmed", "inconclusive").forEach { verdict ->
            val result = post("screen", record(verdict, errors = treatedError))

            assertEquals(422, result.status(), result.text())
            assertEquals("STAGE_RECORD_REFUSED", result.code())
            assertEquals("VERDICT_DIFFERS", result.json().path("detail").path("reason").stringValue())
            assertEquals(verdict, result.json().path("detail").path("verdict").stringValue())
            assertEquals("refuted", result.json().path("detail").path("ceiling").stringValue())
        }
        assertEquals(0, storedCount("screen"))
    }

    @Test
    fun `a confirmed verdict with no treated user is refused with VERDICT_DIFFERS and names inconclusive as the ceiling`() {
        declareFlag("screen")

        val result = post("screen", record("confirmed", treatedUsers = 0))

        assertEquals(422, result.status(), result.text())
        assertEquals("VERDICT_DIFFERS", result.json().path("detail").path("reason").stringValue())
        assertEquals("inconclusive", result.json().path("detail").path("ceiling").stringValue())
        assertEquals(0, storedCount("screen"))
    }

    @Test
    fun `a refuted verdict with a treated evaluation error is stored`() {
        declareFlag("screen")

        assertEquals(201, post("screen", record("refuted", errors = treatedError)).status())
        assertEquals(1, storedCount("screen"))
    }

    @Test
    fun `a confirmed clean record is stored`() {
        declareFlag("screen")

        assertEquals(201, post("screen", record("confirmed")).status())
        assertEquals(1, storedCount("screen"))
    }

    @Test
    fun `a confirmed record with only a control evaluation error is stored`() {
        declareFlag("screen")

        assertEquals(201, post("screen", record("confirmed", errors = controlError)).status())
        assertEquals(1, storedCount("screen"))
    }

    @Test
    fun `a record with an empty evaluation_errors list is stored and answers 201`() {
        declareFlag("screen")

        assertEquals(201, post("screen", record("confirmed", errors = "[]")).status())
        assertEquals(1, storedCount("screen"))
    }

    @Test
    fun `a record with no evaluation_errors field gives 400 FIELD_INVALID and stores no record and no change`() {
        declareFlag("screen")

        val result = post("screen", record("confirmed", errors = null))

        assertEquals(400, result.status(), result.text())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(0, storedCount("screen"))
        assertEquals(0, storedStageRecordChangeCount("screen"))
    }

    @Test
    fun `a malformed evaluation_errors field is refused with FIELD_INVALID and stores nothing`() {
        declareFlag("screen")

        listOf(
            "\"treated\"",
            "null",
            "{\"group\":\"treated\",\"kind\":\"parse_error\"}",
            "[\"treated\"]",
            "[{\"group\":\"both\",\"kind\":\"parse_error\"}]",
            "[{\"group\":\"treated\",\"kind\":\"timeout\"}]",
        ).forEach { errors ->
            val result = post("screen", record("confirmed", errors = errors))

            assertEquals(400, result.status(), "$errors: ${result.text()}")
            assertEquals("FIELD_INVALID", result.code(), errors)
        }
        assertEquals(0, storedCount("screen"))
    }

    @Test
    fun `each rule 1 and rule 2 vector of the shared vectors file is stored at its expected verdict and refused above it`() {
        vectors().forEachIndexed { index, vector ->
            val name = vector.path("name").stringValue()
            val flag = "vector-$index"
            declareFlag(flag)
            val input = vector.path("input")
            val expected = vector.path("expected").path("verdict").stringValue()

            val stored = post(flag, bodyOf(input, expected, index))

            assertEquals(201, stored.status(), "Vector \"$name\": ${stored.text()}")
            if (vector.path("edge").stringValue() != CONTROL_ONLY_EDGE) {
                order.drop(order.indexOf(expected) + 1).forEach { verdict ->
                    val refused = post(flag, bodyOf(input, verdict, index))

                    assertEquals(422, refused.status(), "Vector \"$name\" with $verdict: ${refused.text()}")
                    assertEquals("VERDICT_DIFFERS", refused.json().path("detail").path("reason").stringValue(), name)
                }
            }
            assertEquals(1, storedCount(flag), "Vector \"$name\" stores one record.")
        }
    }

    private fun bodyOf(input: tools.jackson.databind.JsonNode, verdict: String, index: Int): String =
        mapper.writeValueAsString(
            linkedMapOf(
                "stage" to input.path("stage").asInt(),
                "digest" to "sha256:aaa",
                "verdict" to verdict,
                "treated_users" to input.path("treated_users").asInt(),
                "treated_bad_users" to input.path("treated_bad_users").asInt(),
                "control_users" to input.path("control_users").asInt(),
                "control_bad_users" to input.path("control_bad_users").asInt(),
                "evaluation_errors" to input.path("evaluation_errors"),
                "source" to "live-run",
                "reference" to "vector-$index",
                "reason" to "stage record of the shared vector",
            ),
        )

    private fun vectors(): List<tools.jackson.databind.JsonNode> {
        val stream = javaClass.getResourceAsStream("/hard-rule-vectors.json")
            ?: error("No vectors file hard-rule-vectors.json. Add apps/flagger/src/test/resources/hard-rule-vectors.json.")
        val root = stream.use { mapper.readTree(it) }
        return root.path("vectors").filter { it.path("rule").asInt() in setOf(1, 2) }
    }

    companion object {
        const val CONTROL_ONLY_EDGE = "evaluation error on a control user"
    }
}
