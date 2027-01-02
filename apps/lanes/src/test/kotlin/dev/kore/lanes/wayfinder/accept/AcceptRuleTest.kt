package dev.kore.lanes.wayfinder.accept

import dev.kore.lanes.api.ErrorBody
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class AcceptRuleTest {
    private val slice = SliceText(10074, "goal-wayfinder", "Accept a slice", "Give back the text.", listOf("a.kt"), listOf(10070))

    @Test
    fun `runs every rule, and gives the refusal of the first rule that refuses in rule order`() {
        val ran = mutableListOf<String>()
        val rules = AcceptRules(
            listOf(
                AcceptRule { ran.add("first"); null },
                AcceptRule { ran.add("second"); ErrorBody("second-refusal", "m", "n") },
                AcceptRule { ran.add("third"); ErrorBody("third-refusal", "m", "n") },
            ),
        )

        assertThat(rules.refusalOf(slice)?.code).isEqualTo("second-refusal")
        assertThat(ran).containsExactly("first", "second", "third")
    }

    @Test
    fun `gives no refusal when no rule refuses the slice, or no rule is registered`() {
        assertThat(AcceptRules(listOf(AcceptRule { null })).refusalOf(slice)).isNull()
        assertThat(AcceptRules(emptyList()).refusalOf(slice)).isNull()
    }
}
