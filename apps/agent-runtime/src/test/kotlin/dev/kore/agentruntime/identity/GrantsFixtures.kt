package dev.kore.agentruntime.identity

import java.time.Instant
import tools.jackson.databind.json.JsonMapper

internal val TOKEN = listOf("made", "up", "token", "7f3a").joinToString("-")

internal val MAPPER = JsonMapper.builder().build()

internal val SERVICE_CLIENT = "spiffe://cluster.local/ns/agent-runtime--nonprod/sa/agent-runtime"

internal val request = IdentityRequest(
    sandboxId = "sbx-1",
    suborg = "factory",
    product = "agent-runtime",
    lane = "sandboxes",
    idea = "agent-sandboxes",
    requestedBy = "agent-runtime-lead",
    egress = emptyList(),
    secrets = listOf("recording-api"),
    expiresAt = Instant.parse("2026-12-31T12:00:00Z"),
)

internal fun problem(status: Int, code: String? = null, detail: String = "The call was refused."): String {
    val body = linkedMapOf<String, Any>(
        "type" to "about:blank",
        "title" to "Refused",
        "status" to status,
        "detail" to detail,
        "fix" to "Check the grant, then send the call again.",
        "retryable" to false,
    )
    code?.let { body["code"] = it }
    return MAPPER.writeValueAsString(body)
}

internal fun identityJson(
    state: String = "active",
    secrets: List<String> = listOf("recording-api"),
    egress: List<String> = emptyList(),
    suborg: String = "factory",
): String =
    MAPPER.writeValueAsString(
        linkedMapOf<String, Any>(
            "workerIdentityId" to "wid-1",
            "sandboxId" to "sbx-1",
            "suborg" to suborg,
            "product" to "agent-runtime",
            "lane" to "sandboxes",
            "idea" to "agent-sandboxes",
            "requestedBy" to SERVICE_CLIENT,
            "egress" to egress,
            "secrets" to secrets,
            "expiresAt" to "2026-12-31T12:00:00Z",
            "state" to state,
        ),
    )
