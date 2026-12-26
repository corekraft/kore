package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val LIST_RESOURCE = "/text-rules.json"

private val encodedSlash = Regex("%2f|%5c", RegexOption.IGNORE_CASE)
private val spaceSeparators = Regex("""[\p{Z}\uFEFF]""")
private val ticketLink = Regex("""https://github\.com/([^/\s]+/[^/\s]+)/(?:issues|pull)/[0-9]+""")
private val commitShape = Regex("[0-9a-f]{40}")

private class TextRule(
    val name: String,
    val shape: Regex,
    private val records: List<String>,
    val inLinkPath: Boolean,
) {
    fun appliesTo(record: String): Boolean = records.isEmpty() || record in records

    fun finds(texts: List<String>): Boolean = texts.any { shape.containsMatchIn(it) }
}

internal object TextRules {
    private val list: JsonNode = readList()
    private val rules: List<TextRule> = readRules()
    private val repositories: List<String> = textsOf(list.get("allowedRepositories"))
    private val link = Regex(list.get("linkPattern").stringValue())
    private val slug = Regex(list.get("slugPattern").stringValue())
    private val commitFields: List<String> = textsOf(list.get("commitFields"))

    fun isSlug(value: String): Boolean = slug.matches(value)

    fun isTicketLink(value: String): Boolean =
        ticketLink.matchEntire(value)?.groupValues?.get(1) in repositories

    fun isCommitValue(
        value: String,
        field: String,
    ): Boolean = field in commitFields && commitShape.matches(value)

    fun slugPlaces(record: String): List<String> = textsOf(list.get("slugPlaces").get(record))

    fun brokenRulesOf(
        text: String,
        record: String,
    ): List<String> {
        val linkPaths = mutableListOf<String>()
        val outside =
            link.replace(text) { found ->
                if (found.groups["repository"]?.value in repositories) {
                    linkPaths += found.groups["path"]?.value.orEmpty()
                    " "
                } else {
                    found.value
                }
            }
        val readings = readingsOf(outside)
        return rules
            .filter { it.appliesTo(record) }
            .filter { it.finds(readings) || (it.inLinkPath && it.finds(linkPaths)) }
            .map { it.name }
    }

    private fun readingsOf(text: String): List<String> {
        var decoded = text
        while ("%25" in decoded) {
            decoded = decoded.replace("%25", "%")
        }
        decoded = encodedSlash.replace(decoded, "/").replace('\\', '/')
        decoded = decoded.replace("%40", "@").replace("%2e", ".", ignoreCase = true)
        decoded = spaceSeparators.replace(decoded, " ")
        return if (decoded == text) listOf(text) else listOf(text, decoded)
    }

    private fun readList(): JsonNode {
        val resource =
            checkNotNull(TextRules::class.java.getResourceAsStream(LIST_RESOURCE)) {
                "text-rules.json is not on the classpath; " +
                    "the BFF build copies it from apps/undercurrent/schema"
            }
        return resource.use { JsonMapper.builder().build().readTree(it) }
    }

    private fun readRules(): List<TextRule> {
        val read = mutableListOf<TextRule>()
        for (rule in list.get("rules")) {
            val ignoresCase = rule.get("ignoreCase")?.asBoolean() == true
            val options = if (ignoresCase) setOf(RegexOption.IGNORE_CASE) else emptySet()
            read +=
                TextRule(
                    rule.get("name").stringValue(),
                    Regex(rule.get("pattern").stringValue(), options),
                    textsOf(rule.get("records")),
                    rule.get("inLinkPath")?.asBoolean() == true,
                )
        }
        return read
    }

    private fun textsOf(node: JsonNode?): List<String> {
        val texts = mutableListOf<String>()
        node?.forEachIndexed { _, item -> texts += item.stringValue() }
        return texts
    }
}
