package dev.kore.bff.wayfinder

import dev.kore.bff.cockpit.TextRules
import tools.jackson.databind.JsonNode

data class GraphRefusal(
    val pointer: String,
    val rule: String,
    val fix: String,
)

private val TOP_FIELDS = setOf("schemaVersion", "version", "lanes", "needsYou")
private val LANE_FIELDS = setOf("name", "goal", "progress", "workNow", "nextSlice", "laterSlices")
private val PROGRESS_FIELDS = setOf("done", "total")
private val SLICE_FIELDS = setOf("title", "link")
private val NOTE_FIELDS = setOf("title", "link", "reason")
private val SLUG = Regex("^(?![a-z0-9-]*[0-9a-f]{20})[a-z0-9-]{1,40}$")
private val LINK = Regex("^https://github\\.com/corekraft/kore/(issues|pull)/[0-9]+$")
private const val TITLE_MAX = 120
private const val REASON_MAX = 240

object WayfinderGraphCheck {
    fun check(json: JsonNode): List<GraphRefusal> {
        val found = mutableListOf<GraphRefusal>()
        if (!shape(json, TOP_FIELDS, "\$", found)) return found
        if (json.get("schemaVersion").wholeOrNull() != 1L) {
            found += GraphRefusal("\$.schemaVersion", "schema-version", SCHEMA_FIX)
        }
        whole(json.get("version"), "\$.version", found)
        list(json.get("lanes"), "\$.lanes", found) { lane, pointer -> lane(lane, pointer, found) }
        list(json.get("needsYou"), "\$.needsYou", found) { item, pointer ->
            slice(item, pointer, NOTE_FIELDS, found)
        }
        return found
    }

    private fun lane(
        node: JsonNode,
        pointer: String,
        found: MutableList<GraphRefusal>,
    ) {
        if (!shape(node, LANE_FIELDS, pointer, found)) return
        name(node.get("name"), "$pointer.name", found)
        text(node.get("goal"), "$pointer.goal", TITLE_MAX, found)
        val progress = "$pointer.progress"
        if (shape(node.get("progress"), PROGRESS_FIELDS, progress, found)) {
            val done = node.get("progress").get("done")
            val total = node.get("progress").get("total")
            whole(done, "$progress.done", found)
            whole(total, "$progress.total", found)
            val doneCount = done.wholeOrNull()
            val totalCount = total.wholeOrNull()
            if (doneCount != null && totalCount != null && doneCount > totalCount) {
                found += GraphRefusal("$progress.done", "done-above-total", DONE_FIX)
            }
        }
        list(node.get("workNow"), "$pointer.workNow", found) { slice, at ->
            slice(slice, at, SLICE_FIELDS, found)
        }
        node
            .get("nextSlice")
            ?.takeUnless { it.isNull }
            ?.let {
                slice(it, "$pointer.nextSlice", NOTE_FIELDS, found)
            }
        list(node.get("laterSlices"), "$pointer.laterSlices", found) { slice, at ->
            slice(slice, at, SLICE_FIELDS, found)
        }
    }

    private fun slice(
        node: JsonNode,
        pointer: String,
        names: Set<String>,
        found: MutableList<GraphRefusal>,
    ) {
        if (!shape(node, names, pointer, found)) return
        text(node.get("title"), "$pointer.title", TITLE_MAX, found)
        pattern(node.get("link"), "$pointer.link", LINK, "not-link", LINK_FIX, found)
        if ("reason" in names) text(node.get("reason"), "$pointer.reason", REASON_MAX, found)
    }

    private fun shape(
        node: JsonNode?,
        names: Set<String>,
        pointer: String,
        found: MutableList<GraphRefusal>,
    ): Boolean {
        if (node == null || !node.isObject) {
            found += GraphRefusal(pointer, "not-object", "Send an object at $pointer.")
            return false
        }
        names
            .filter { node.get(it) == null }
            .forEach { found += GraphRefusal("$pointer.$it", "missing-field", "Add $it.") }
        node
            .properties()
            .map { it.key }
            .withIndex()
            .filter { it.value !in names }
            .forEach { (index, key) ->
                val label =
                    if (TextRules.brokenRulesOf(key, RECORD).isEmpty()) {
                        key
                    } else {
                        "<key ${index + 1}>"
                    }
                found +=
                    GraphRefusal(
                        "$pointer.$label",
                        "unknown-field",
                        "Remove $label. The layout names only ${names.sorted().joinToString(", ")}.",
                    )
            }
        return true
    }

    private fun list(
        node: JsonNode?,
        pointer: String,
        found: MutableList<GraphRefusal>,
        each: (JsonNode, String) -> Unit,
    ) {
        if (node == null || !node.isArray) {
            found += GraphRefusal(pointer, "not-list", "Send a list at $pointer, empty if none.")
            return
        }
        node.forEachIndexed { index, item -> each(item, "$pointer[$index]") }
    }

    private fun whole(
        node: JsonNode?,
        pointer: String,
        found: MutableList<GraphRefusal>,
    ) {
        if (node.wholeOrNull() == null) {
            found += GraphRefusal(pointer, "not-whole-number", WHOLE_FIX)
        }
    }

    private fun name(
        node: JsonNode?,
        pointer: String,
        found: MutableList<GraphRefusal>,
    ) {
        val value = node?.takeIf { it.isString }?.asString()
        when {
            value == null || !SLUG.matches(value) -> {
                found += GraphRefusal(pointer, "not-slug", SLUG_FIX)
            }

            else -> {
                val broken = TextRules.brokenRulesOf(value, RECORD)
                if (broken.isNotEmpty()) {
                    found += GraphRefusal(pointer, "text-rule", textFix(broken))
                }
            }
        }
    }

    private fun text(
        node: JsonNode?,
        pointer: String,
        max: Int,
        found: MutableList<GraphRefusal>,
    ) {
        val value = node?.takeIf { it.isString }?.asString()
        when {
            value == null || value.isEmpty() || value.length > max -> {
                found += GraphRefusal(pointer, "not-text", "Send text of 1 to $max characters.")
            }

            else -> {
                val broken = TextRules.brokenRulesOf(value, RECORD)
                if (broken.isNotEmpty()) {
                    found += GraphRefusal(pointer, "text-rule", textFix(broken))
                }
            }
        }
    }

    private fun pattern(
        node: JsonNode?,
        pointer: String,
        regex: Regex,
        rule: String,
        fix: String,
        found: MutableList<GraphRefusal>,
    ) {
        val value = node?.takeIf { it.isString }?.asString()
        if (value == null || !regex.matches(value)) found += GraphRefusal(pointer, rule, fix)
    }
}

private const val SCHEMA_FIX = "Set schemaVersion to the integer 1."
private const val SLUG_FIX =
    "Use a lowercase name of 1 to 40 letters, digits and hyphens, with no run of 20 or more hex characters."
private const val LINK_FIX =
    "Use an issue or pull request link of https://github.com/corekraft/kore/."
private const val WHOLE_FIX = "Send a whole number from 0 to 9223372036854775807."
private const val DONE_FIX = "Send done at most total: lower done, or raise total."
private const val RECORD = "wayfinder-graph"

private fun JsonNode?.wholeOrNull(): Long? =
    if (this != null && isIntegralNumber && canConvertToLong() && asLong() >= 0) asLong() else null

private fun textFix(rules: List<String>): String =
    "Remove what these text rules refuse: ${rules.joinToString(", ")}. Send the text again."
