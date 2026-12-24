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
        get() =
            fieldFixes[pointer.substringAfterLast('/')]?.get(rule)
                ?: fixes[rule]
                ?: "Change the field so that it meets the layout."
}

private val fixes =
    mapOf(
        "maxBytes" to "Send a body of at most 16 KiB.",
        "maxItems" to "Send at most 50 requests.",
        "maxLength" to "Shorten the value to its limit.",
        "minLength" to "Send at least one character.",
        "pattern" to "Send a value of the shape that the layout names.",
        "enum" to "Send one of the words that the layout lists.",
        "type" to "Send the JSON type that the layout names.",
        "minimum" to "Send a whole number of 0 or more.",
        "required" to "Add the field that the layout requires.",
        "unknown-field" to
            "Remove each field that the layout does not name. A name that holds a path, a token, " +
                "an email or an owner name is not shown: check each field of this object.",
        "object" to "Send a JSON object.",
        "redaction" to
            "Remove the path, the token, the email, the owner name, the tailnet address " +
                "or a run of 32 or more letters, digits, +, _ or = with no break. " +
                "Reword a word that starts with / or a web address outside " +
                "https://github.com/corekraft/.",
        "spend-null-together" to "Send spendCents and currency both null, or both set.",
    )

private const val REQUESTS_MAX = 50
private const val KEY_MAX = 60
private const val TITLE_MAX = 120
private const val PRODUCT_MAX = 40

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

private const val TIME_FIX = "Send a UTC time that ends in Z, such as 2026-12-23T08:00:00Z."
private const val LINK_FIX =
    "Send a link to an issue or a pull request of https://github.com/corekraft/, " +
        "such as https://github.com/corekraft/kore/issues/1."
private const val COUNT_FIX = "Send a whole number of 0 or more."
private val stationFix = "Send one of ${stationNames.joinToString(", ")}."
private val bandFix = "Send one of ${bandWords.joinToString(", ")}."
private val signFix = "Send one of ${signWords.joinToString(", ")}."
private const val STRING_FIX = "Send the value as a JSON string."
private const val CURRENCY_FIX = "Send a JSON string of three capital letters, or null."
private const val REQUESTS_FIX = "Send requests as a JSON array of request objects."

private val fieldFixes: Map<String, Map<String, String>> =
    mapOf(
        "schemaVersion" to mapOf("enum" to "Send schemaVersion as the whole number 1."),
        "kind" to mapOf("enum" to "Send kind as the word lane."),
        "product" to
            mapOf(
                "pattern" to
                    "Send a product of 1 to $PRODUCT_MAX characters: lower-case letters, " +
                        "digits and hyphens, such as undercurrent.",
                "type" to STRING_FIX,
            ),
        "observedAt" to
            mapOf(
                "minLength" to TIME_FIX,
                "maxLength" to
                    "Send a UTC time of at most $TEXT_MAX characters, ending in Z, " +
                        "such as 2026-12-23T08:00:00Z.",
                "pattern" to TIME_FIX,
                "type" to STRING_FIX,
            ),
        "title" to
            mapOf(
                "minLength" to "Send a title of at least one character.",
                "maxLength" to "Shorten the title to $TITLE_MAX characters or fewer.",
                "type" to STRING_FIX,
            ),
        "key" to
            mapOf(
                "minLength" to "Send a key of at least one character.",
                "maxLength" to "Shorten the key to $KEY_MAX characters or fewer.",
                "type" to STRING_FIX,
            ),
        "link" to
            mapOf(
                "minLength" to LINK_FIX,
                "maxLength" to "Shorten the link to $TEXT_MAX characters or fewer.",
                "pattern" to LINK_FIX,
                "type" to STRING_FIX,
            ),
        "currency" to
            mapOf(
                "pattern" to "Send three capital letters, such as USD, or null.",
                "type" to CURRENCY_FIX,
            ),
        "requests" to mapOf("type" to REQUESTS_FIX),
        "station" to mapOf("enum" to stationFix),
        "band" to mapOf("enum" to bandFix),
        "sign" to mapOf("enum" to signFix),
        "spendCents" to mapOf("type" to COUNT_FIX, "minimum" to COUNT_FIX),
    ) + stationNames.associateWith { mapOf("type" to COUNT_FIX, "minimum" to COUNT_FIX) }

private val laneRunShape = Regex("""[A-Za-z0-9+_=]{32,}""")

private fun hidesText(text: String): Boolean =
    containsRedaction(text) ||
        AT_SIGN in text ||
        leaksOwnerOrNamedToken(text) ||
        laneRunShape.containsMatchIn(text) ||
        tailnetShape.containsMatchIn(text) ||
        failsStricterCheck(text)

private class SubjectWalk {
    val refusals = mutableListOf<SubjectRefusal>()

    fun body(node: JsonNode) {
        if (!fields(node, "", bodyFields)) return
        field(node, "", "schemaVersion") { value, pointer ->
            if (!(value.isInt && value.intValue() == 1)) refuse(pointer, "enum")
        }
        field(node, "", "kind") { value, pointer -> word(value, pointer, setOf("lane")) }
        field(node, "", "product") { value, pointer ->
            shape(value, pointer) { productShape.matches(it) }
        }
        field(node, "", "observedAt") { value, pointer ->
            text(value, pointer, 1, TEXT_MAX) { UtcDateTime.isValid(it) }
        }
        field(node, "", "stations") { value, pointer ->
            if (fields(value, pointer, stationNames)) {
                stationNames.forEach { name ->
                    field(value, pointer, name) { child, path -> count(child, path) }
                }
            }
        }
        field(node, "", "requests") { value, pointer -> requests(value, pointer) }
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
            redacted(value, path)
        }
        field(node, pointer, "station") { value, path -> word(value, path, stationNames.toSet()) }
        field(node, pointer, "band") { value, path -> word(value, path, bandWords) }
        field(node, pointer, "sign") { value, path -> word(value, path, signWords) }
        field(node, pointer, "spendCents") { value, path ->
            if (!value.isNull) count(value, path)
        }
        field(node, pointer, "currency") { value, path ->
            if (!value.isNull) shape(value, path) { currencyShape.matches(it) }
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

    private fun shape(
        value: JsonNode,
        pointer: String,
        valid: (String) -> Boolean,
    ) {
        if (!value.isString) {
            refuse(pointer, "type")
        } else if (!valid(value.stringValue())) {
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
