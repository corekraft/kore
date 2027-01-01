package dev.kore.lanes.requests

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.redaction.refusal
import java.net.URI
import java.net.URISyntaxException
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class CreateRequestDraft(val title: String, val product: String, val sourceLink: String)

private val json = JsonMapper.builder().build()

private val slugPattern = Regex("^[a-z0-9]+(-[a-z0-9]+)*$")

fun parseCreateRequest(body: String?): CreateRequestDraft {
    val node = body?.takeIf { it.isNotBlank() }?.let { text ->
        try {
            json.readTree(text)
        } catch (failure: JacksonException) {
            null
        }
    }
    if (node == null || !node.isObject) {
        badRequest(
            "The body is not a JSON object with the fields title, product and sourceLink.",
            "Send the request again with a JSON object that holds title, product and sourceLink.",
        )
    }
    val title = node.textOf("title")
    if (title == null || title.codePointCount(0, title.length) !in 1..200) {
        badRequest(
            "The title is not a text of 1 to 200 characters.",
            "Send the request again with a title of 1 to 200 characters that names the idea.",
        )
    }
    refusal(title)?.let {
        badRequest(
            "The title holds a $it, which Lanes does not store.",
            "Send the request again with a title that holds no token and no path of a home folder.",
        )
    }
    val product = node.textOf("product")
    if (product == null || !slugPattern.matches(product)) {
        badRequest(
            "The product is not a slug. Send a lower-case slug such as `lanes`.",
            "Send the request again with a product slug such as `lanes`.",
        )
    }
    val sourceLink = node.textOf("sourceLink")
    if (sourceLink == null || !isHttpsLinkWithoutCredentials(sourceLink)) {
        badRequest(
            "The source link is not an https link with no credentials.",
            "Send the request again with a full source link that starts with `https://`, without user name or password.",
        )
    }
    refusal(sourceLink.replace(commitHash, ""))?.let {
        badRequest(
            "The source link holds a $it, which Lanes does not store.",
            "Send the request again with a link that holds no token and no path of a home folder.",
        )
    }
    return CreateRequestDraft(title, product, sourceLink)
}

fun checkRequestFilter(product: String?, state: String?) {
    if (product != null && !slugPattern.matches(product)) {
        badRequest(
            "The product query is not a slug. Send a lower-case slug such as `lanes`.",
            "Send the query parameter product as a slug such as `lanes`.",
        )
    }
    if (state != null && state !in REQUEST_STATES) {
        badRequest(
            "The state query is not a state of a request. Send one of ${REQUEST_STATES.joinToString()}.",
            "Send the query parameter state as one of the six states, such as `received`.",
        )
    }
}

internal fun JsonNode.textOf(field: String): String? = get(field)?.takeIf { it.isString }?.asString()

internal val commitHash = Regex("/(commit|blob|tree)/[0-9a-fA-F]{40}(?![0-9a-fA-F])")

internal fun isHttpsLinkWithoutCredentials(sourceLink: String): Boolean =
    try {
        val uri = URI(sourceLink)
        val authority = uri.rawAuthority
        uri.scheme == "https" && authority != null && !authority.contains('@')
    } catch (failure: URISyntaxException) {
        false
    }

private fun badRequest(message: String, next: String): Nothing =
    throw RequestRefused(ErrorBody(code = "bad-request", message = message, next = next))
