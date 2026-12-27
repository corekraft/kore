package dev.kore.lanes.rules

object RulesFolder {
    const val DEFAULTS_FILE = "defaults.yaml"
    private const val RULE_SUFFIX = ".yaml"

    fun check(files: RuleFiles): List<String> {
        val problems = mutableListOf<String>()
        val names = files.names()
        if (DEFAULTS_FILE in names) {
            collectProblem(problems) { NormalAges.parse(DEFAULTS_FILE, files.read(DEFAULTS_FILE)) }
        } else {
            problems +=
                "The rules folder has no $DEFAULTS_FILE. Add it with the normal age in minutes of each working state under \"normalAgeMinutes\"."
        }
        names
            .filter { it.endsWith(RULE_SUFFIX) && it != DEFAULTS_FILE }
            .sorted()
            .forEach { name -> collectProblem(problems) { RuleFile.parse(name, files.read(name)) } }
        return problems
    }

    private fun collectProblem(problems: MutableList<String>, parse: () -> Any) {
        try {
            parse()
        } catch (problem: IllegalArgumentException) {
            problems += problem.message.orEmpty()
        }
    }
}
