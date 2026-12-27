package dev.kore.lanes.rules

import tools.jackson.databind.JsonNode

object RuleFile {
    fun parse(fileName: String, text: String): Rule {
        val root = readJsonObject(fileName, text)
        val undeclared = root.properties().map { it.key }.firstOrNull { it !in RuleSchema.fields }
        require(undeclared == null) {
            "Rule file \"$fileName\" has the field \"$undeclared\", which the schema does not declare. Use only: ${RuleSchema.fields.joinToString(", ")}"
        }
        val name = requiredText(fileName, root, "name")
        val event = requiredText(fileName, root, "event")
        require(event in RuleSchema.events) {
            "Rule file \"$fileName\" names the event \"$event\", which is not one of the ${RuleSchema.events.size} events. Use one of: ${RuleSchema.events.joinToString(", ")}"
        }
        val guard = parseGuard(fileName, requiredText(fileName, root, "guard"))
        val actions = parseActions(fileName, root)
        val text = parseText(fileName, root)
        return Rule(name = name, event = event, guard = guard, actions = actions, text = text)
    }

    private fun parseGuard(fileName: String, guard: String): Guard =
        when {
            guard == "any" -> Guard.AnyState
            guard.startsWith("request:") ->
                Guard.Request(stateOf(fileName, guard, "request", guard.removePrefix("request:"), RuleSchema.requestStates))
            guard.startsWith("leaf:") ->
                Guard.Leaf(stateOf(fileName, guard, "leaf", guard.removePrefix("leaf:"), RuleSchema.leafStates))
            else ->
                throw IllegalArgumentException(
                    "Rule file \"$fileName\" has the guard \"$guard\", which is none of the three forms. Write any, request:<state> or leaf:<state>."
                )
        }

    private fun stateOf(fileName: String, guard: String, kind: String, state: String, allowed: List<String>): String {
        require(state in allowed) {
            "Rule file \"$fileName\" has the guard \"$guard\", which names \"$state\" as a $kind state. The $kind states are: ${allowed.joinToString(", ")}"
        }
        return state
    }

    private fun parseActions(fileName: String, root: JsonNode): List<String> {
        val node = requiredNode(fileName, root, "actions")
        require(node.isArray) {
            "Rule file \"$fileName\" needs \"actions\" to be a list of action names. Write it as a JSON array, such as [\"write-timeline-line\"]."
        }
        require(node.size() > 0) {
            "Rule file \"$fileName\" has an empty \"actions\" list. Give it at least one action. Use one of: ${RuleSchema.actions.joinToString(", ")}"
        }
        val actions = mutableListOf<String>()
        for (item in node) {
            require(item.isString) {
                "Rule file \"$fileName\" has an action that is not a string. Write each action as a name, such as \"write-timeline-line\"."
            }
            actions += item.asString()
        }
        actions.forEach { action ->
            require(action in RuleSchema.actions) {
                "Rule file \"$fileName\" names the action \"$action\", which is not on the closed list of actions. Use one of: ${RuleSchema.actions.joinToString(", ")}. Lanes never merges; the judge does."
            }
        }
        return actions
    }

    private fun parseText(fileName: String, root: JsonNode): String {
        val text = requiredText(fileName, root, "text")
        val length = text.codePointCount(0, text.length)
        require(length <= RuleSchema.MAX_TEXT_LENGTH) {
            "Rule file \"$fileName\" has a text of $length characters. The timeline line must be at most ${RuleSchema.MAX_TEXT_LENGTH} characters. Shorten the text."
        }
        return text
    }

    private fun requiredText(fileName: String, root: JsonNode, field: String): String {
        val node = requiredNode(fileName, root, field)
        require(node.isString && node.asString().isNotBlank()) {
            "Rule file \"$fileName\" needs \"$field\" to be a string that is not empty."
        }
        return node.asString()
    }

    private fun requiredNode(fileName: String, root: JsonNode, field: String): JsonNode {
        val node = root.get(field)
        require(node != null && !node.isNull) {
            "Rule file \"$fileName\" has no \"$field\". Give each rule the five fields: ${RuleSchema.fields.joinToString(", ")}"
        }
        return node
    }
}
