package dev.kore.lanes.rules

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class RuleFileTest {
    private fun ruleJson(
        name: String? = "ci-green-moves-leaf",
        event: String = "ci-finished",
        guard: String = "leaf:eligible",
        actions: String = "[\"move-leaf-state\", \"write-timeline-line\"]",
        text: String = "CI finished green for the leaf.",
    ): String {
        val fields =
            listOfNotNull(
                name?.let { "\"name\": \"$it\"" },
                "\"event\": \"$event\"",
                "\"guard\": \"$guard\"",
                "\"actions\": $actions",
                "\"text\": \"$text\"",
            )
        return fields.joinToString(prefix = "{", postfix = "}", separator = ", ")
    }

    @Test
    fun `passes a rule with one event, a leaf guard, two actions and a short text`() {
        val rule = RuleFile.parse("ci-green-moves-leaf.yaml", ruleJson())

        assertThat(rule.name).isEqualTo("ci-green-moves-leaf")
        assertThat(rule.event).isEqualTo("ci-finished")
        assertThat(rule.guard).isEqualTo(Guard.Leaf("eligible"))
        assertThat(rule.actions).containsExactly("move-leaf-state", "write-timeline-line")
        assertThat(rule.text).isEqualTo("CI finished green for the leaf.")
    }

    @Test
    fun `reads the guard any as a guard that holds in every state`() {
        val rule = RuleFile.parse("any.yaml", ruleJson(guard = "any"))

        assertThat(rule.guard).isEqualTo(Guard.AnyState)
    }

    @Test
    fun `reads a guard of the form request colon state as a request guard`() {
        val rule = RuleFile.parse("specced.yaml", ruleJson(guard = "request:specced"))

        assertThat(rule.guard).isEqualTo(Guard.Request("specced"))
    }

    @Test
    fun `refuses the action merge-pull-request and names it`() {
        assertThatThrownBy {
            RuleFile.parse("merge.yaml", ruleJson(actions = "[\"merge-pull-request\"]"))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("merge-pull-request")
    }

    @Test
    fun `refuses the action stop-sandbox and names it`() {
        assertThatThrownBy {
            RuleFile.parse("stop.yaml", ruleJson(actions = "[\"stop-sandbox\"]"))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("stop-sandbox")
    }

    @Test
    fun `refuses an event outside the eleven and names it`() {
        assertThatThrownBy {
            RuleFile.parse("broke.yaml", ruleJson(event = "ci-broke"))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("ci-broke")
    }

    @Test
    fun `refuses a text of 161 characters and names the limit of 160`() {
        assertThatThrownBy {
            RuleFile.parse("long.yaml", ruleJson(text = "x".repeat(161)))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("160")
    }

    @Test
    fun `passes a text of exactly 160 characters`() {
        val rule = RuleFile.parse("edge.yaml", ruleJson(text = "x".repeat(160)))

        assertThat(rule.text).hasSize(160)
    }

    @Test
    fun `refuses a rule with no name and names the missing field`() {
        assertThatThrownBy {
            RuleFile.parse("unnamed.yaml", ruleJson(name = null))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("\"name\"")
    }

    @Test
    fun `refuses a guard with no form and lists the three forms`() {
        assertThatThrownBy {
            RuleFile.parse("bare.yaml", ruleJson(guard = "eligible"))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("request:<state>")
    }

    @Test
    fun `refuses a leaf guard that names a request state and names the state`() {
        assertThatThrownBy {
            RuleFile.parse("wrong-kind.yaml", ruleJson(guard = "leaf:specced"))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("specced")
    }

    @Test
    fun `refuses a request guard that names a leaf state and names the state`() {
        assertThatThrownBy {
            RuleFile.parse("wrong-kind.yaml", ruleJson(guard = "request:eligible"))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("eligible")
    }

    @Test
    fun `refuses a rule with an empty action list and names the actions field`() {
        assertThatThrownBy {
            RuleFile.parse("idle.yaml", ruleJson(actions = "[]"))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("\"actions\"")
    }

    @Test
    fun `refuses a field the schema does not declare and names it`() {
        val withExtra = ruleJson().removeSuffix("}") + ", \"priority\": 3}"

        assertThatThrownBy {
            RuleFile.parse("extra.yaml", withExtra)
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("priority")
    }

    @Test
    fun `refuses text that is not JSON and names the file`() {
        assertThatThrownBy {
            RuleFile.parse("broken.yaml", "{")
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("broken.yaml")
    }
}
