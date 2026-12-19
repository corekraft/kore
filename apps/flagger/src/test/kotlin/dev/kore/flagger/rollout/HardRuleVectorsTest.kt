package dev.kore.flagger.rollout

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class HardRuleVectorsTest {
    private val mapper = JsonMapper.builder().build()

    @Test
    fun `reads at least one vector from the shared vectors file`() {
        val vectors = vectors()
        assertTrue(
            vectors.isNotEmpty(),
            "The file $FILE holds no vector. Add a \"vectors\" array with one object for each vector.",
        )
    }

    @Test
    fun `gives each vector a rule tag of 1, 2 or 3`() {
        vectors().forEach { vector ->
            val rule = vector.path("rule")
            assertTrue(
                rule.isIntegralNumber && rule.asInt() in RULES,
                "Vector \"${nameOf(vector)}\" needs the field \"rule\" set to 1, 2 or 3. " +
                    "Use 1 for an evaluation error on a treated user, 2 for no data and 3 for the sample ratio.",
            )
        }
    }

    @Test
    fun `gives each vector every input field and an expected verdict`() {
        vectors().forEach { vector ->
            val input = vector.path("input")
            INPUT_FIELDS.forEach { field ->
                assertTrue(
                    input.has(field),
                    "Vector \"${nameOf(vector)}\" has no input \"$field\". " +
                        "Add it. Use null for the percentage of a stage with no percentage.",
                )
            }
            val verdict = vector.path("expected").path("verdict").takeIf { it.isString }?.stringValue()
            assertTrue(
                verdict != null && verdict in StageRecord.VERDICTS,
                "Vector \"${nameOf(vector)}\" needs the expected verdict \"expected.verdict\" set to " +
                    "${StageRecord.VERDICTS.joinToString(", ")}. It is \"$verdict\" now.",
            )
        }
    }

    @Test
    fun `covers each of the three hard rules`() {
        val rules = vectors().map { it.path("rule").asInt() }.toSet()
        assertEquals(
            RULES,
            rules,
            "The vectors cover the rules $rules. Add a vector for each rule 1, 2 and 3.",
        )
    }

    @Test
    fun `holds the p value in pValue on each alpha boundary vector`() {
        val boundary = vectors().filter { edgeOf(it).startsWith(ALPHA_BOUNDARY) }
        assertEquals(
            2,
            boundary.size,
            "The file needs two alpha boundary vectors, one above alpha and one at or below it. It holds ${boundary.size}.",
        )
        boundary.forEach { vector ->
            assertTrue(
                vector.path("pValue").isNumber,
                "Vector \"${nameOf(vector)}\" needs its exact two-sided p value in the number field \"pValue\".",
            )
        }
    }

    @Test
    fun `puts the boundary p values on either side of the alpha limit`() {
        val boundary = vectors().filter { edgeOf(it).startsWith(ALPHA_BOUNDARY) }
        val above = boundary.single { edgeOf(it) == EDGE_ABOVE }
        val atOrBelow = boundary.single { edgeOf(it) == EDGE_AT_OR_BELOW }
        val pAbove = above.path("pValue").doubleValue()
        val pAtOrBelow = atOrBelow.path("pValue").doubleValue()
        assertTrue(
            pAbove > ALPHA,
            "Vector \"${nameOf(above)}\" is above alpha, so its pValue must be above $ALPHA. It is $pAbove.",
        )
        assertTrue(
            pAtOrBelow <= ALPHA,
            "Vector \"${nameOf(atOrBelow)}\" is at or below alpha, so its pValue must be at most $ALPHA. It is $pAtOrBelow.",
        )
    }

    private fun vectors(): List<JsonNode> {
        val stream = javaClass.getResourceAsStream("/$FILE")
            ?: error("No vectors file $FILE. Add apps/flagger/src/test/resources/$FILE.")
        val root = stream.use { mapper.readTree(it) }
        return root.path("vectors").toList()
    }

    private fun nameOf(vector: JsonNode): String = vector.path("name").takeIf { it.isString }?.stringValue() ?: "(unnamed)"

    private fun edgeOf(vector: JsonNode): String = vector.path("edge").takeIf { it.isString }?.stringValue() ?: ""

    companion object {
        const val FILE = "hard-rule-vectors.json"
        val RULES = setOf(1, 2, 3)
        val INPUT_FIELDS = listOf(
            "stage",
            "percentage",
            "treated_users",
            "control_users",
            "treated_bad_users",
            "control_bad_users",
            "evaluation_errors",
        )
        const val ALPHA_BOUNDARY = "alpha boundary"
        const val EDGE_ABOVE = "alpha boundary, p above alpha"
        const val EDGE_AT_OR_BELOW = "alpha boundary, p at or below alpha"
        const val ALPHA = 0.001
    }
}
