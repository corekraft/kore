package dev.kore.lanes.rules

object RuleSet {
    private const val RULE_SUFFIX = ".yaml"

    fun load(files: RuleFiles, log: (String) -> Unit): List<Rule> =
        files.names()
            .filter { it.endsWith(RULE_SUFFIX) && it != RulesFolder.DEFAULTS_FILE }
            .sorted()
            .mapNotNull { name -> parseOrSkip(name, files, log) }

    private fun parseOrSkip(name: String, files: RuleFiles, log: (String) -> Unit): Rule? =
        try {
            RuleFile.parse(name, files.read(name))
        } catch (problem: IllegalArgumentException) {
            log("Skipped rule file \"$name\": ${problem.message}")
            null
        }
}
