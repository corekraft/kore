package dev.kore.lanes.rules

class NormalAges private constructor(private val minutes: Map<String, Int>) {
    fun minutesFor(state: String): Int = minutes.getValue(state)

    companion object {
        private const val FIELD = "normalAgeMinutes"

        fun parse(fileName: String, text: String): NormalAges {
            val root = readJsonObject(fileName, text)
            val ages = root.get(FIELD)
            require(ages != null && ages.isObject) {
                "\"$fileName\" needs a \"$FIELD\" object with the normal age in minutes of each working state: ${RuleSchema.workingStates.joinToString(", ")}"
            }
            val extra = ages.properties().map { it.key }.firstOrNull { it !in RuleSchema.workingStates }
            require(extra == null) {
                "\"$fileName\" gives a normal age for \"$extra\", which is not a working state. Use only: ${RuleSchema.workingStates.joinToString(", ")}"
            }
            val minutes =
                RuleSchema.workingStates.associateWith { state ->
                    val value = ages.get(state)
                    require(value != null) {
                        "\"$fileName\" has no normal age for \"$state\". Add \"$state\" with its normal age in minutes, such as 1440."
                    }
                    require(value.isInt && value.intValue() > 0) {
                        "\"$fileName\" gives \"$state\" a normal age that is not a positive whole number of minutes. Write it as a number such as 1440."
                    }
                    value.intValue()
                }
            return NormalAges(minutes)
        }
    }
}
