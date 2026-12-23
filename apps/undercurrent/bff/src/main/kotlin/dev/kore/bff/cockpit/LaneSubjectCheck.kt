package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

object LaneSubjectCheck {
    fun check(json: JsonNode): List<SubjectRefusal> {
        if (json.toString().toByteArray(Charsets.UTF_8).size > MAX_BYTES) {
            return listOf(SubjectRefusal("", "maxBytes"))
        }
        return SubjectWalk().apply { body(json) }.refusals
    }
}

data class SubjectRefusal(
    val pointer: String,
    val rule: String,
) {
    val fix: String
        get() = fixes[rule] ?: "Change the field so that it meets the layout."
}

private val fixes =
    mapOf(
        "maxBytes" to "Send a body of at most 16 KiB.",
        "maxItems" to "Send at most 50 requests.",
        "maxLength" to "Shorten the value: 120 characters for a title, 60 for a key, 80 for a link.",
        "minLength" to "Send at least one character.",
        "pattern" to "Send a value of the shape that the layout names.",
        "enum" to "Send one of the words that the layout lists.",
        "type" to "Send the JSON type that the layout names.",
        "minimum" to "Send a whole number of 0 or more.",
        "required" to "Add the field that the layout requires.",
        "unknown-field" to "Remove the field, because the layout does not name it.",
        "object" to "Send a JSON object.",
        "redaction" to "Remove the path, the token, the email, the owner name or the tailnet address.",
        "spend-null-together" to "Send spendCents and currency both null, or both set.",
    )

private const val REQUESTS_MAX = 50
private const val KEY_MAX = 60
private const val TITLE_MAX = 120
private const val PRODUCT_MAX = 40
private const val CURRENCY_LENGTH = 3

private val stationNames = listOf("received", "grilling", "specced", "delivering", "live")
private val bandWords = setOf("normal", "late", "old", "unknown")
private val signWords = setOf("ok", "late", "old", "?")
private val bodyFields =
    listOf("schemaVersion", "kind", "product", "observedAt", "stations", "requests")
private val requestFields =
    listOf("key", "title", "link", "station", "spendCents", "currency", "band", "sign")

private val productShape = Regex("[a-z0-9-]{1,40}")
private val linkShape = Regex("""https://github\.com/corekraft/[^/\s]+/(issues|pull)/[0-9]+""")
private val currencyShape = Regex("[A-Z]{3}")
private val tailnetShape = Regex("""\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2}\b""")

private fun hidesText(text: String): Boolean =
    containsRedaction(text) ||
        AT_SIGN in text ||
        leaksIdentity(text) ||
        tailnetShape.containsMatchIn(text)

private class SubjectWalk {
    val refusals = mutableListOf<SubjectRefusal>()

    fun body(node: JsonNode) {
        if (!fields(node, "", bodyFields)) return
        field(node, "", "schemaVersion") { value, pointer ->
            if (!(value.isInt && value.intValue() == 1)) refuse(pointer, "enum")
        }
        field(node, "", "kind") { value, pointer -> word(value, pointer, setOf("lane")) }
        field(node, "", "product") { value, pointer ->
            text(value, pointer, 1, PRODUCT_MAX) { productShape.matches(it) }
        }
        field(node, "", "observedAt") { value, pointer ->
            text(value, pointer, 1, TEXT_MAX) { UtcDateTime.isValid(it) }
        }
        field(node, "", "stations") { value, pointer -> stations(value, pointer) }
        field(node, "", "requests") { value, pointer -> requests(value, pointer) }
    }

    private fun stations(
        node: JsonNode,
        pointer: String,
    ) {
        if (!fields(node, pointer, stationNames)) return
        stationNames.forEach { name ->
            field(node, pointer, name) { value, path -> count(value, path) }
        }
    }

    private fun requests(
        node: JsonNode,
        pointer: String,
    ) {
        if (!node.isArray) {
            refuse(pointer, "type")
            return
        }
        if (node.size() > REQUESTS_MAX) refuse(pointer, "maxItems")
        node.forEachIndexed { index, request -> request(request, "$pointer/$index") }
    }

    private fun request(
        node: JsonNode,
        pointer: String,
    ) {
        if (!fields(node, pointer, requestFields)) return
        field(node, pointer, "key") { value, path ->
            text(value, path, 1, KEY_MAX)
            redacted(value, path)
        }
        field(node, pointer, "title") { value, path ->
            text(value, path, 1, TITLE_MAX)
            redacted(value, path)
        }
        field(node, pointer, "link") { value, path ->
            text(value, path, 1, TEXT_MAX) { linkShape.matches(it) }
        }
        field(node, pointer, "station") { value, path -> word(value, path, stationNames.toSet()) }
        field(node, pointer, "band") { value, path -> word(value, path, bandWords) }
        field(node, pointer, "sign") { value, path -> word(value, path, signWords) }
        field(node, pointer, "spendCents") { value, path ->
            if (!value.isNull) count(value, path)
        }
        field(node, pointer, "currency") { value, path ->
            if (!value.isNull) {
                text(value, path, CURRENCY_LENGTH, CURRENCY_LENGTH) { currencyShape.matches(it) }
            }
        }
        val spend = node.get("spendCents")
        val currency = node.get("currency")
        if (spend != null && currency != null && spend.isNull != currency.isNull) {
            refuse("$pointer/spendCents", "spend-null-together")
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
        node
            .properties()
            .map { it.key }
            .filterNot { it in known }
            .forEach { name ->
                val hidden = hidesText(name)
                refuse(
                    if (hidden) pointer else "$pointer/${escapePointerToken(name)}",
                    "unknown-field",
                )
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
        min: Int,
        max: Int,
        valid: (String) -> Boolean = { true },
    ) {
        if (!value.isString) {
            refuse(pointer, "type")
            return
        }
        val text = value.stringValue()
        val length = text.codePointCount(0, text.length)
        if (length < min) {
            refuse(pointer, "minLength")
        } else if (length > max) {
            refuse(pointer, "maxLength")
        } else if (!valid(text)) {
            refuse(pointer, "pattern")
        }
    }

    private fun redacted(
        value: JsonNode,
        pointer: String,
    ) {
        if (value.isString && hidesText(value.stringValue())) refuse(pointer, "redaction")
    }

    private fun word(
        value: JsonNode,
        pointer: String,
        words: Set<String>,
    ) {
        if (!value.isString || value.stringValue() !in words) refuse(pointer, "enum")
    }

    private fun count(
        value: JsonNode,
        pointer: String,
    ) {
        if (!isInteger(value)) {
            refuse(pointer, "type")
        } else if (value.decimalValue().signum() < 0) {
            refuse(pointer, "minimum")
        }
    }

    private fun refuse(
        pointer: String,
        rule: String,
    ) {
        refusals += SubjectRefusal(pointer, rule)
    }
}
