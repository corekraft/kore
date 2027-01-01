package dev.kore.lanes.flags

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FlagsTest {
    private val thirteenFlags =
        listOf(
            "lanes-claims",
            "lanes-claims-mirror",
            "lanes-weights",
            "lanes-requests",
            "lanes-rules",
            "lanes-digest",
            "lanes-undercurrent-push",
            "lanes-line-fields",
            "lanes-mcp",
            "lanes-view",
            "lanes-lane-records",
            "lanes-work",
            "lanes-spend",
        )

    @Test
    fun `reports each of the thirteen flags off with the default source`() {
        thirteenFlags.forEach { flagName ->
            assertThat(isOn(flagName)).describedAs(flagName).isFalse()
        }
    }

    @Test
    fun `reports the undeclared name lanes-unknown as off`() {
        assertThat(isOn("lanes-unknown")).isFalse()
    }

    @Test
    fun `reports an undeclared name as off even when the source holds it on`() {
        assertThat(isOn("lanes-unknown") { true }).isFalse()
    }

    @Test
    fun `reports only lanes-claims on when the test source holds lanes-claims on`() {
        val source: FlagSource = { flagName -> flagName == "lanes-claims" }

        assertThat(isOn("lanes-claims", source)).isTrue()
        thirteenFlags.drop(1).forEach { flagName ->
            assertThat(isOn(flagName, source)).describedAs(flagName).isFalse()
        }
    }

    @Test
    fun `reports a flag off when its source fails, and never throws`() {
        val source: FlagSource = { error("the flag store is unreachable") }

        assertThat(isOn("lanes-claims", source)).isFalse()
    }
}
