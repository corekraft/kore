package dev.kore.lanes.spend

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.redaction.refusal
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class RecordSpendDraft(
    val request: String,
    val leaf: Int?,
    val kind: String,
    val amountCents: Long,
    val currency: String,
    val source: String,
    val entryId: String,
)

class SpendRefused(val error: ErrorBody) : RuntimeException(error.message)

private const val MAX_REQUEST_KEY_CHARACTERS = 32
private const val MAX_SOURCE_CHARACTERS = 100
private const val MAX_ENTRY_ID_CHARACTERS = 64

private val json = JsonMapper.builder().build()
private val requestKeyPattern = Regex("^[a-z0-9]+(-[a-z0-9]+)*-[0-9]+$")
private val currencyPattern = Regex("^[A-Z]{3}$")
private val kinds = setOf("sandbox", "grilling")

fun parseRecordSpend(body: String?): RecordSpendDraft {
    val node =
        body?.takeIf { it.isNotBlank() }?.let { text ->
            try {
                json.readTree(text)
            } catch (failure: JacksonException) {
                null
            }
        }
    if (node == null || !node.isObject) {
        badRequest(
            "The body is not a JSON object with the fields request, leaf, kind, amountCents, currency, source and entryId.",
            "Send the spend again with a JSON object that holds request, leaf, kind, amountCents, currency, source and entryId.",
        )
    }
    val request = textOf(node, "request")
    if (request == null || request.length > MAX_REQUEST_KEY_CHARACTERS || !requestKeyPattern.matches(request)) {
        badRequest(
            "The request is not a request key. A request key is a product slug, a dash and a whole number, such as `lanes-1`.",
            "Send the spend again with the request field set to the key of an existing request, such as `lanes-1`.",
        )
    }
    val leaf = leafOf(node)
    val kind = textOf(node, "kind")
    if (kind == null || kind !in kinds) {
        badRequest(
            "The kind is not one of the two spend kinds. Send `sandbox` or `grilling`.",
            "Send the spend again with kind set to `sandbox` or `grilling`.",
        )
    }
    val amountNode = node.get("amountCents")
    if (amountNode == null || !amountNode.isIntegralNumber || !amountNode.canConvertToLong() || amountNode.asLong() < 0) {
        badRequest(
            "The amountCents is not a whole number of zero or more. Send amountCents as a JSON integer such as 250.",
            "Send the spend again with amountCents as a whole number of zero or more, in the smallest unit of the currency.",
        )
    }
    val currency = textOf(node, "currency")
    if (currency == null || !currencyPattern.matches(currency)) {
        badRequest(
            "The currency is not three capital letters. Send a currency such as `USD`.",
            "Send the spend again with currency as three capital letters, such as `USD`.",
        )
    }
    val source = textOf(node, "source")
    if (source == null || source.codePointCount(0, source.length) !in 1..MAX_SOURCE_CHARACTERS) {
        badRequest(
            "The source is not a text of 1 to $MAX_SOURCE_CHARACTERS characters.",
            "Send the spend again with source as a text of 1 to $MAX_SOURCE_CHARACTERS characters that names where the spend came from.",
        )
    }
    refusal(source)?.let {
        badRequest(
            "The source holds a $it, which Lanes does not store.",
            "Send the spend again with a source that holds no token and no path of a home folder.",
        )
    }
    val entryId = entryIdOf(node)
    refusal(entryId)?.let {
        badRequest(
            "The entryId holds a $it, which Lanes does not store.",
            "Send the spend again with an entryId that holds no token and no path of a home folder.",
        )
    }
    return RecordSpendDraft(
        request = request,
        leaf = leaf,
        kind = kind,
        amountCents = amountNode.asLong(),
        currency = currency,
        source = source,
        entryId = entryId,
    )
}

private fun textOf(node: JsonNode, field: String): String? =
    node.get(field)?.takeIf { it.isString }?.asString()

private fun leafOf(node: JsonNode): Int? {
    val leafNode = node.get("leaf")
        ?: badRequest(
            "The leaf is missing. Send leaf as the number of an issue of one or more, or null.",
            "Send the spend again with leaf set to an issue number of one or more, or null when the spend belongs to no leaf.",
        )
    if (leafNode.isNull) return null
    if (!leafNode.isIntegralNumber || !leafNode.canConvertToInt() || leafNode.asInt() < 1) {
        badRequest(
            "The leaf is not an issue number of one or more. Send leaf as a JSON integer such as 11, or null.",
            "Send the spend again with leaf set to an issue number of one or more, or null when the spend belongs to no leaf.",
        )
    }
    return leafNode.asInt()
}

private fun entryIdOf(node: JsonNode): String {
    val entryNode = node.get("entryId")
    if (entryNode == null || entryNode.isNull) {
        badRequest(
            "The entryId is missing. Send entryId as a text of 1 to $MAX_ENTRY_ID_CHARACTERS characters.",
            "Send the spend again with entryId set to a text of 1 to $MAX_ENTRY_ID_CHARACTERS characters.",
        )
    }
    if (!entryNode.isString) {
        badRequest(
            "The entryId is not a text. Send entryId as a text of 1 to $MAX_ENTRY_ID_CHARACTERS characters.",
            "Send the spend again with entryId as a text of 1 to $MAX_ENTRY_ID_CHARACTERS characters.",
        )
    }
    val entryId = entryNode.asString()
    if (entryId.codePointCount(0, entryId.length) !in 1..MAX_ENTRY_ID_CHARACTERS) {
        badRequest(
            "The entryId is not a text of 1 to $MAX_ENTRY_ID_CHARACTERS characters.",
            "Send the spend again with entryId as a text of 1 to $MAX_ENTRY_ID_CHARACTERS characters.",
        )
    }
    return entryId
}

private fun badRequest(message: String, next: String): Nothing =
    throw SpendRefused(ErrorBody(code = "bad-request", message = message, next = next))
