package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiException
import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.flags.FlagState
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.LocalDate
import kotlin.math.abs

class SampleRatioVectorsTest {
    private val mapper = JsonMapper.builder().build()

    @Test
    fun `gives each rule 3 vector the sample ratio text that its expected checks name`() {
        rule3Vectors().forEach { vector ->
            val input = vector.path("input")
            val actual =
                sampleRatioOf(
                    stage = input.path("stage").asInt(),
                    percentage = nullableInt(input, "percentage"),
                    treatedUsers = input.path("treated_users").asInt(),
                    controlUsers = input.path("control_users").asInt(),
                )

            assertEquals(vector.path("expected").path("checks").path("sample_ratio").stringValue(""), actual.wire, nameOf(vector))
        }
    }

    @Test
    fun `gives each rule 3 vector the ceiling refuted where it refutes and confirmed where it waits`() {
        rule3Vectors().forEach { vector ->
            val expected = vector.path("expected").path("verdict").stringValue("")
            val want =
                when (expected) {
                    "refuted" -> "refuted"
                    "inconclusive" -> "confirmed"
                    else -> error("Vector ${nameOf(vector)} expects the verdict $expected, which has no ceiling of this test.")
                }

            assertEquals(want, recordOf(vector).ceiling(nullableInt(vector.path("input"), "percentage")), nameOf(vector))
        }
    }

    @Test
    fun `computes the exact two-sided p value of each alpha boundary vector to a relative error of 1e-12`() {
        alphaBoundaryVectors().forEach { vector ->
            val input = vector.path("input")
            val treated = input.path("treated_users").asInt()
            val control = input.path("control_users").asInt()
            val percentage = input.path("percentage").asInt()
            val expected = vector.path("pValue").doubleValue()

            val actual = exactTwoSidedPValue(trials = treated + control, successes = treated, percent = percentage)

            val relativeError = abs(actual - expected) / expected
            assertTrue(relativeError <= 1e-12, "Vector ${nameOf(vector)} has the p value $expected, and the check gave $actual, a relative error of $relativeError.")
        }
    }

    @Test
    fun `puts the p value of the passing boundary vector above alpha and of the failing one at or below it`() {
        val above = alphaBoundaryVectors().single { edgeOf(it) == HardRuleVectorsTest.EDGE_ABOVE }
        val atOrBelow = alphaBoundaryVectors().single { edgeOf(it) == HardRuleVectorsTest.EDGE_AT_OR_BELOW }

        val pAbove = exactTwoSidedPValue(trials = trialsOf(above), successes = treatedOf(above), percent = percentOf(above))
        val pAtOrBelow = exactTwoSidedPValue(trials = trialsOf(atOrBelow), successes = treatedOf(atOrBelow), percent = percentOf(atOrBelow))

        assertTrue(pAbove > HardRuleVectorsTest.ALPHA, "The passing boundary vector has the p value $pAbove, which is not above alpha.")
        assertTrue(pAtOrBelow <= HardRuleVectorsTest.ALPHA, "The failing boundary vector has the p value $pAtOrBelow, which is above alpha.")
    }

    private fun rule3Vectors(): List<JsonNode> = vectors().filter { it.path("rule").asInt() == 3 }

    private fun alphaBoundaryVectors(): List<JsonNode> = rule3Vectors().filter { edgeOf(it).startsWith(HardRuleVectorsTest.ALPHA_BOUNDARY) }

    private fun vectors(): List<JsonNode> {
        val stream =
            javaClass.getResourceAsStream("/${HardRuleVectorsTest.FILE}")
                ?: error("No vectors file ${HardRuleVectorsTest.FILE}. Add apps/flagger/src/test/resources/${HardRuleVectorsTest.FILE}.")
        return stream.use { mapper.readTree(it) }.path("vectors").toList()
    }

    private fun recordOf(vector: JsonNode): StageRecord {
        val input = vector.path("input")
        return StageRecord(
            app = "app", flag = "screen", stage = input.path("stage").asInt(), digest = "sha256:aaa",
            verdict = vector.path("expected").path("verdict").stringValue(""), source = "live-run", reference = "vector",
            treatedUsers = input.path("treated_users").asInt(),
            treatedBadUsers = input.path("treated_bad_users").asInt(),
            controlUsers = input.path("control_users").asInt(),
            controlBadUsers = input.path("control_bad_users").asInt(),
            evaluationErrors = input.path("evaluation_errors").toList().map { item ->
                EvaluationError(
                    group = AudienceGroup.valueOf(item.path("group").stringValue("").uppercase()),
                    kind = EvaluationErrorKind.valueOf(item.path("kind").stringValue("").uppercase()),
                )
            },
        )
    }

    private fun trialsOf(vector: JsonNode): Int = treatedOf(vector) + vector.path("input").path("control_users").asInt()

    private fun treatedOf(vector: JsonNode): Int = vector.path("input").path("treated_users").asInt()

    private fun percentOf(vector: JsonNode): Int = vector.path("input").path("percentage").asInt()

    private fun nameOf(vector: JsonNode): String = vector.path("name").stringValue("(unnamed)")

    private fun edgeOf(vector: JsonNode): String = vector.path("edge").stringValue("")

    private fun nullableInt(node: JsonNode, field: String): Int? = node.path(field).takeUnless { it.isNull || it.isMissingNode }?.asInt()
}

class SampleRatioTest {
    private val treatedError = EvaluationError(AudienceGroup.TREATED, EvaluationErrorKind.PROVIDER_FATAL)

    private fun record(
        treatedUsers: Int = 40,
        controlUsers: Int = 38,
        verdict: String = "confirmed",
        errors: List<EvaluationError> = emptyList(),
    ) = StageRecord(
        app = "app", flag = "screen", stage = 3, digest = "sha256:aaa", verdict = verdict,
        source = "live-run", reference = "run-0001",
        treatedUsers = treatedUsers, treatedBadUsers = 0, controlUsers = controlUsers, controlBadUsers = 1,
        evaluationErrors = errors,
    )

    private fun flag(percentage: Int?) =
        FlagState(
            app = "app", flag = "screen", kind = "staged", source = "service", owner = "undercurrent-lead",
            safetyPattern = "dark-launch", expiresOn = LocalDate.of(2099, 1, 1), digest = "sha256:aaa",
            stage = 3, revision = 1, stageClockStartsAt = null, percentage = percentage,
        )

    @Test
    fun `reports not testable when the treated group expects 7 users, and tests when it expects exactly 8`() {
        assertEquals(SampleRatio.NOT_TESTABLE, sampleRatioOf(3, 50, treatedUsers = 7, controlUsers = 7))
        assertEquals(SampleRatio.PASSED, sampleRatioOf(3, 50, treatedUsers = 8, controlUsers = 8))
    }

    @Test
    fun `reports not testable when the control group expects 7 users, and tests when it expects exactly 8`() {
        assertEquals(SampleRatio.NOT_TESTABLE, sampleRatioOf(3, 90, treatedUsers = 63, controlUsers = 7))
        assertEquals(SampleRatio.PASSED, sampleRatioOf(3, 90, treatedUsers = 72, controlUsers = 8))
    }

    @Test
    fun `reports not testable at 100 percent and with no user, without dividing by zero`() {
        assertEquals(SampleRatio.NOT_TESTABLE, sampleRatioOf(3, 100, treatedUsers = 500, controlUsers = 0))
        assertEquals(SampleRatio.NOT_TESTABLE, sampleRatioOf(3, 50, treatedUsers = 0, controlUsers = 0))
    }

    @Test
    fun `reports not applicable below stage 3 and at stage 3 with no percentage`() {
        assertEquals(SampleRatio.NOT_APPLICABLE, sampleRatioOf(2, 10, treatedUsers = 40, controlUsers = 960))
        assertEquals(SampleRatio.NOT_APPLICABLE, sampleRatioOf(3, null, treatedUsers = 40, controlUsers = 960))
    }

    @Test
    fun `reports failed for a treated share that misses the percentage and passed for one that does not`() {
        assertEquals(SampleRatio.FAILED, sampleRatioOf(3, 10, treatedUsers = 40, controlUsers = 960))
        assertEquals(SampleRatio.FAILED, sampleRatioOf(3, 50, treatedUsers = 553, controlUsers = 447))
        assertEquals(SampleRatio.PASSED, sampleRatioOf(3, 50, treatedUsers = 552, controlUsers = 448))
    }

    @Test
    fun `gives the ceiling refuted for a failed sample ratio of a clean record`() {
        assertEquals("refuted", record(treatedUsers = 40, controlUsers = 960).ceiling(10))
    }

    @Test
    fun `keeps a treated evaluation error refuting a record whose sample ratio passes`() {
        assertEquals("refuted", record(treatedUsers = 8, controlUsers = 8, errors = listOf(treatedError)).ceiling(50))
    }

    @Test
    fun `keeps the ceiling inconclusive for a record with no treated user, whatever the control count`() {
        assertEquals("inconclusive", record(treatedUsers = 0, controlUsers = 1000).ceiling(10))
    }

    @Test
    fun `leaves the ceiling confirmed when the sample ratio is not testable or not applicable`() {
        assertEquals("confirmed", record(treatedUsers = 40, controlUsers = 38).ceiling(10))
        assertEquals("confirmed", record(treatedUsers = 40, controlUsers = 960).ceiling(null))
    }

    @Test
    fun `refuses a confirmed record of a failed sample ratio with detail sample_ratio failed`() {
        val error = assertThrows(ApiException::class.java) { record(treatedUsers = 40, controlUsers = 960).refuseAgainst(flag(percentage = 10)) }

        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, error.status)
        assertEquals("STAGE_RECORD_REFUSED", error.code)
        assertEquals(
            mapOf("reason" to "VERDICT_DIFFERS", "verdict" to "confirmed", "ceiling" to "refuted", "sample_ratio" to "failed"),
            error.detail,
        )
    }
}

class SampleRatioStoredRecordTest : ApiTest() {
    private fun declareWithPercentage(flag: String, percentage: Int) {
        declareFlag(flag)
        val set =
            request(
                "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
                """{"base_revision":1,"reason":"set the share of the test","percentage":$percentage}""",
                "audience-$app-$flag-$percentage",
            )
        check(set.status() == 200) { set.text() }
    }

    private fun post(flag: String, verdict: String, treatedUsers: Int, controlUsers: Int) =
        request(
            "POST", "/api/v1/apps/$app/flags/$flag/stage-records", PLATFORM,
            """{"stage":3,"digest":"sha256:aaa","verdict":"$verdict","treated_users":$treatedUsers,"treated_bad_users":0,""" +
                """"control_users":$controlUsers,"control_bad_users":0,"source":"live-run","reference":"run-0001",""" +
                """"reason":"stage 3 record of the sample ratio","evaluation_errors":[]}""",
            "sample-ratio-$app-$flag-$verdict-$treatedUsers-$controlUsers",
        )

    private fun storedCount(flag: String): Int =
        jdbc.sql("SELECT count(*) FROM stage_records WHERE app = :app AND flag = :flag")
            .param("app", app).param("flag", flag).query(Int::class.java).single()

    @Test
    fun `stores an inconclusive stage 3 record whose sample ratio passes, the verdict of the passing vector`() {
        declareWithPercentage("screen", 50)

        val result = post("screen", "inconclusive", treatedUsers = 552, controlUsers = 448)

        assertEquals(201, result.status(), result.text())
        assertEquals(1, storedCount("screen"))
    }

    @Test
    fun `stores a refuted stage 3 record whose sample ratio fails`() {
        declareWithPercentage("screen", 50)

        val result = post("screen", "refuted", treatedUsers = 553, controlUsers = 447)

        assertEquals(201, result.status(), result.text())
        assertEquals(1, storedCount("screen"))
    }

    @Test
    fun `refuses a confirmed stage 3 record whose sample ratio fails with VERDICT_DIFFERS and detail sample_ratio failed, and stores nothing`() {
        declareWithPercentage("screen", 50)

        val result = post("screen", "confirmed", treatedUsers = 553, controlUsers = 447)

        assertEquals(422, result.status(), result.text())
        assertEquals("STAGE_RECORD_REFUSED", result.code())
        assertEquals("VERDICT_DIFFERS", result.json().path("detail").path("reason").stringValue(""))
        assertEquals("failed", result.json().path("detail").path("sample_ratio").stringValue(""))
        assertEquals(0, storedCount("screen"))
    }

    @Test
    fun `stores a confirmed stage 3 record whose sample ratio is not testable`() {
        declareWithPercentage("screen", 10)

        val result = post("screen", "confirmed", treatedUsers = 7, controlUsers = 63)

        assertEquals(201, result.status(), result.text())
        assertEquals(1, storedCount("screen"))
    }
}
