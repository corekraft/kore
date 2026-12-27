package dev.kore.lanes.rules

import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class RulesFolderTest {
    private class MapRuleFiles(private val files: Map<String, String>) : RuleFiles {
        override fun names(): List<String> = files.keys.toList()

        override fun read(name: String): String = files.getValue(name)
    }

    private val defaults =
        """{"normalAgeMinutes": {"received": 1440, "grilling": 2880, "specced": 1440, "delivering": 10080}}"""

    private val validRule =
        """{"name": "ci-green-moves-leaf", "event": "ci-finished", "guard": "leaf:eligible", """ +
            """"actions": ["move-leaf-state"], "text": "CI finished green."}"""

    @Test
    fun `passes a folder with the defaults file and one valid rule file`() {
        val problems =
            RulesFolder.check(
                MapRuleFiles(mapOf("defaults.yaml" to defaults, "ci-green.yaml" to validRule)),
            )

        assertThat(problems).isEmpty()
    }

    @Test
    fun `names each rule file that fails the schema and keeps the valid one out of the report`() {
        val mergeRule = validRule.replace("move-leaf-state", "merge-pull-request")

        val problems =
            RulesFolder.check(
                MapRuleFiles(
                    mapOf(
                        "defaults.yaml" to defaults,
                        "ci-green.yaml" to validRule,
                        "merge.yaml" to mergeRule,
                    ),
                ),
            )

        assertThat(problems).hasSize(1)
        assertThat(problems.single()).contains("merge.yaml", "merge-pull-request")
    }

    @Test
    fun `names the defaults file when a working state has no normal age`() {
        val noGrilling = defaults.replace("\"grilling\": 2880, ", "")

        val problems = RulesFolder.check(MapRuleFiles(mapOf("defaults.yaml" to noGrilling)))

        assertThat(problems).hasSize(1)
        assertThat(problems.single()).contains("defaults.yaml", "grilling")
    }

    @Test
    fun `names the defaults file when the folder has none`() {
        val problems = RulesFolder.check(MapRuleFiles(mapOf("ci-green.yaml" to validRule)))

        assertThat(problems).hasSize(1)
        assertThat(problems.single()).contains("defaults.yaml")
    }

    @Test
    fun `passes the rules folder of this service`() {
        val problems = RulesFolder.check(DirectoryRuleFiles(File("rules")))

        assertThat(problems).isEmpty()
    }
}
