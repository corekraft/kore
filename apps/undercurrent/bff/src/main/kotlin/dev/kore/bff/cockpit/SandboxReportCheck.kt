package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

data class SandboxRefusal(
    val pointer: String,
    val rule: String,
    val fix: String,
)

object SandboxReportCheck {
    fun check(json: JsonNode): List<SandboxRefusal> {
        if (json.toString().toByteArray(Charsets.UTF_8).size > MAX_BYTES) {
            return listOf(SandboxRefusal("", "maxBytes", MAX_BYTES_FIX))
        }
        return SandboxWalk().apply { body(json) }.refusals
    }
}

private const val MAX_BYTES_FIX = "Send a body of at most 16 KiB."
private const val SLUG_MAX = 40
private const val TIME_FIX = "Send a UTC time that ends in Z, such as 2026-12-28T09:00:00Z."
private const val LINK_FIX =
    "Send a link to an issue or a pull request of an allowed repository, such as " +
        "https://github.com/corekraft/kore/issues/9477."
private const val STRING_FIX = "Send the value as a JSON string."
private const val OBJECT_FIX = "Send a JSON object."
private const val REDACTION_FIX =
    "Remove the path, the token, the email, the owner name, the network address " +
        "or a run of 32 or more letters, digits, +, _ or = with no break. " +
        "Reword a web address that is not an allowed link."
private const val SLUG_FIX =
    "Send a name of 1 to $SLUG_MAX characters: lower-case letters, digits and hyphens, " +
        "with no run of 20 or more hex characters, such as sandbox-rows-1."
private const val SCHEMA_VERSION_FIX = "Send schemaVersion as the whole number 1."
private const val KIND_FIX = "Send kind as the word sandbox."
private const val STATE_FIX =
    "Send state as one of working, waiting, checked, refused, failed, suspended or ended."

private val sandboxStates =
    setOf("working", "waiting", "checked", "refused", "failed", "suspended", "ended")
private val bodyFields =
    listOf("schemaVersion", "kind", "observedAt", "product", "lane", "sandbox", "state", "workItem")
private val slugFields = listOf("product", "lane", "sandbox")

private const val UNKNOWN_FIELD_FIX =
    "Remove each field that the layout does not name. " +
        "Its name is not shown: check each field of this object."
private const val REQUIRED_FIX = "Add the field that the layout requires."
private const val MIN_LENGTH_FIX = "Send at least one character."
private const val MAX_LENGTH_FIX = "Shorten the value to its limit."
private const val SHAPE_FIX = "Send the value of the shape that the layout names."

private val ruleFixes =
    mapOf(
        "maxBytes" to MAX_BYTES_FIX,
        "unknown-field" to UNKNOWN_FIELD_FIX,
        "required" to REQUIRED_FIX,
        "redaction" to REDACTION_FIX,
        "object" to OBJECT_FIX,
        "type" to STRING_FIX,
        "minLength" to MIN_LENGTH_FIX,
        "maxLength" to MAX_LENGTH_FIX,
    )

private val pointerFixes =
    mapOf(
        "/state" to STATE_FIX,
        "/kind" to KIND_FIX,
        "/schemaVersion" to SCHEMA_VERSION_FIX,
        "/observedAt" to TIME_FIX,
        "/workItem/link" to LINK_FIX,
    )

private fun fixFor(
    rule: String,
    pointer: String,
): String =
    ruleFixes[rule]
        ?: pointerFixes[pointer]
        ?: if (pointer.substringAfterLast('/') in slugFields) SLUG_FIX else SHAPE_FIX

private fun hidesSandboxText(text: String): Boolean =
    containsRedaction(text) ||
        leaksOwnerOrNamedToken(text) ||
        TextRules.brokenRulesOf(text, "lane-subject").isNotEmpty()

private class SandboxWalk {
    val refusals = mutableListOf<SandboxRefusal>()

    fun body(node: JsonNode) {
        if (!fields(node, "", bodyFields)) return
        field(node, "", "schemaVersion") { value, pointer ->
            if (!(value.isInt && value.intValue() == 1)) refuse(pointer, "enum")
        }
        field(node, "", "kind") { value, pointer -> word(value, pointer, setOf("sandbox")) }
        field(node, "", "observedAt") { value, pointer ->
            text(value, pointer, TEXT_MAX) { UtcDateTime.isValid(it) }
        }
        slugFields.forEach { name ->
            field(node, "", name) { value, pointer ->
                text(value, pointer, SLUG_MAX) { TextRules.isSlug(it) }
            }
        }
        field(node, "", "state") { value, pointer -> word(value, pointer, sandboxStates) }
        field(node, "", "workItem") { value, pointer -> workItem(value, pointer) }
    }

    private fun workItem(
        node: JsonNode,
        pointer: String,
    ) {
        if (!fields(node, pointer, listOf("link"))) return
        field(node, pointer, "link") { value, path ->
            text(value, path, TEXT_MAX) { TextRules.isTicketLink(it) }
        }
    }

    private fun fields(
        node: JsonNode,
        pointer: String,
        known: List<String>,
    ): Boolean {
        if (!node.isObject) {
            refuse(pointer, "object")
            return false
        }
        known.filterNot { node.has(it) }.forEach { refuse("$pointer/$it", "required") }
        if (node.properties().any { it.key !in known }) {
            refuse("$pointer/<unknown-field>", "unknown-field")
        }
        return true
    }

    private fun field(
        node: JsonNode,
        pointer: String,
        name: String,
        check: (JsonNode, String) -> Unit,
    ) {
        if (node.has(name)) check(node.get(name), "$pointer/$name")
    }

    private fun text(
        value: JsonNode,
        pointer: String,
        max: Int,
        valid: (String) -> Boolean = { true },
    ) {
        if (!value.isString) {
            refuse(pointer, "type")
            return
        }
        val text = value.stringValue()
        val length = text.codePointCount(0, text.length)
        when {
            length < 1 -> refuse(pointer, "minLength")
            length > max -> refuse(pointer, "maxLength")
            !valid(text) -> refuse(pointer, "pattern")
            hidesSandboxText(text) -> refuse(pointer, "redaction")
        }
    }

    private fun word(
        value: JsonNode,
        pointer: String,
        words: Set<String>,
    ) {
        if (!value.isString || value.stringValue() !in words) refuse(pointer, "enum")
    }

    private fun refuse(
        pointer: String,
        rule: String,
    ) {
        refusals += SandboxRefusal(pointer, rule, fixFor(rule, pointer))
    }
}
