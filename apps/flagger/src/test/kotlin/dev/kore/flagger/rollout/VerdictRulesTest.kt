package dev.kore.flagger.rollout

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class VerdictRulesTest {
    private val mapper = JsonMapper.builder().build()

    @TestFactory
    fun `passes each vector of the evaluation error rule and the no data rule in the shared vectors file`(): List<DynamicTest> =
        vectorsOfTheTwoRules().map { vector ->
            dynamicTest(nameOf(vector)) {
                val expected = HardRuleVerdict.valueOf(vector.path("expected").path("verdict").asString().uppercase())
                assertEquals(expected, recomputeHardRuleVerdict(inputOf(vector)), "Vector \"${nameOf(vector)}\" gave the wrong verdict.")
            }
        }

    @Test
    fun `reads a vector for the evaluation error rule and one for the no data rule from the shared vectors file`() {
        val rules = vectorsOfTheTwoRules().map { it.path("rule").asInt() }.toSet()
        assertEquals(
            setOf(1, 2),
            rules,
            "The shared vectors file must hold a vector for the evaluation error rule and one for the no data rule. It holds the rule tags $rules.",
        )
    }

    @Test
    fun `refutes a stage with an evaluation error of any kind on a treated user`() {
        EvaluationErrorKind.entries.forEach { kind ->
            val input = HardRuleInput(
                treatedUsers = 1,
                evaluationErrors = listOf(EvaluationError(AudienceGroup.TREATED, kind)),
            )

            assertEquals(
                HardRuleVerdict.REFUTED,
                recomputeHardRuleVerdict(input),
                "A $kind error on a treated user must refute the stage.",
            )
        }
    }

    @Test
    fun `keeps an evaluation error on a control user from refuting a stage`() {
        val input = HardRuleInput(
            treatedUsers = 1,
            evaluationErrors = listOf(EvaluationError(AudienceGroup.CONTROL, EvaluationErrorKind.PROVIDER_FATAL)),
        )

        assertEquals(HardRuleVerdict.INCONCLUSIVE, recomputeHardRuleVerdict(input))
    }

    @Test
    fun `never gives refuted for a stage with no treated user`() {
        val withoutErrors = HardRuleInput(treatedUsers = 0, evaluationErrors = emptyList())
        val withControlError = HardRuleInput(
            treatedUsers = 0,
            evaluationErrors = listOf(EvaluationError(AudienceGroup.CONTROL, EvaluationErrorKind.PARSE_ERROR)),
        )

        assertEquals(HardRuleVerdict.INCONCLUSIVE, recomputeHardRuleVerdict(withoutErrors))
        assertEquals(HardRuleVerdict.INCONCLUSIVE, recomputeHardRuleVerdict(withControlError))
    }

    private fun vectorsOfTheTwoRules(): List<JsonNode> =
        allVectors().filter { it.path("rule").asInt() in setOf(1, 2) }

    private fun inputOf(vector: JsonNode): HardRuleInput {
        val input = vector.path("input")
        val errors = input.path("evaluation_errors").toList().map { error ->
            EvaluationError(
                group = AudienceGroup.valueOf(error.path("group").asString().uppercase()),
                kind = EvaluationErrorKind.valueOf(error.path("kind").asString().uppercase()),
            )
        }
        return HardRuleInput(
            treatedUsers = input.path("treated_users").asInt(),
            evaluationErrors = errors,
        )
    }

    private fun allVectors(): List<JsonNode> {
        val stream = javaClass.getResourceAsStream("/$VECTORS_FILE")
            ?: error("No vectors file $VECTORS_FILE. Add apps/flagger/src/test/resources/$VECTORS_FILE.")
        val root = stream.use { mapper.readTree(it) }
        val vectors = root.path("vectors").toList()
        assertTrue(vectors.isNotEmpty(), "The file $VECTORS_FILE holds no vector. Add a \"vectors\" array.")
        return vectors
    }

    private fun nameOf(vector: JsonNode): String = vector.path("name").asString()

    companion object {
        const val VECTORS_FILE = "hard-rule-vectors.json"
    }
}
