package dev.kore.lanes.requests

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.redaction.refusal
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class SpecRequestDraft(val briefLink: String, val specIssue: Int)

data class CloseRequestDraft(val reason: String, val note: String?)

private val moveJson = JsonMapper.builder().build()

fun parseSpecRequest(body: String?): SpecRequestDraft {
    val node = parseObject(body, "briefLink and specIssue")
    val briefLink = node.textOf("briefLink")
    if (briefLink == null || !isHttpsLinkWithoutCredentials(briefLink)) {
        badMoveRequest(
            "The brief link is not an https link with no credentials.",
            "Send the request again with a full brief link that starts with `https://`, without user name or password.",
        )
    }
    refusal(briefLink.replace(commitHash, ""))?.let {
        badMoveRequest(
            "The brief link holds a $it, which Lanes does not store.",
            "Send the request again with a brief link that holds no token and no path of a home folder.",
        )
    }
    val issueNode = node.get("specIssue")
    if (issueNode == null || !issueNode.isIntegralNumber) {
        badMoveRequest(
            "The spec issue is not a whole number.",
            "Send the request again with the number of the spec issue, a whole number of 1 or more.",
        )
    }
    if (!issueNode.canConvertToInt()) {
        badMoveRequest(
            "The spec issue is not a whole number of 1 or more.",
            "Send the request again with the number of the spec issue, a whole number of 1 or more.",
        )
    }
    val issue = issueNode.intValue()
    if (issue < 1) {
        badMoveRequest(
            "The spec issue is not a whole number of 1 or more.",
            "Send the request again with the number of the spec issue, a whole number of 1 or more.",
        )
    }
    return SpecRequestDraft(briefLink, issue)
}

const val MAX_NOTE_LENGTH = 500

fun parseCloseRequest(body: String?): CloseRequestDraft {
    val node = parseObject(body, "reason")
    val reason = node.textOf("reason")
    if (reason == null || reason !in END_REASONS) {
        badMoveRequest(
            "The reason is not an end reason. The end reasons are ${END_REASONS.joinToString()}.",
            "Send the request again with one of ${END_REASONS.joinToString()} as the reason.",
        )
    }
    val noteNode = node.get("note")
    if (noteNode != null && !noteNode.isNull && !noteNode.isString) {
        badMoveRequest(
            "The note is not text.",
            "Send the request again with the note as text.",
        )
    }
    val note = noteNode?.takeIf { it.isString }?.asString()
    if (note != null && note.codePointCount(0, note.length) > MAX_NOTE_LENGTH) {
        badMoveRequest(
            "The note is longer than $MAX_NOTE_LENGTH characters.",
            "Send the request again with a note of at most $MAX_NOTE_LENGTH characters.",
        )
    }
    note?.let { refusal(it) }?.let {
        badMoveRequest(
            "The note holds a $it, which Lanes does not store.",
            "Send the request again with a note that holds no token and no path of a home folder.",
        )
    }
    return CloseRequestDraft(reason, note)
}

private fun parseObject(body: String?, fields: String): JsonNode {
    val node = body?.takeIf { it.isNotBlank() }?.let { text ->
        try {
            moveJson.readTree(text)
        } catch (failure: JacksonException) {
            null
        }
    }
    if (node == null || !node.isObject) {
        badMoveRequest(
            "The body is not a JSON object with the fields $fields.",
            "Send the request again with a JSON object that holds $fields.",
        )
    }
    return node
}

private fun badMoveRequest(message: String, next: String): Nothing =
    throw RequestRefused(ErrorBody(code = "bad-request", message = message, next = next))
