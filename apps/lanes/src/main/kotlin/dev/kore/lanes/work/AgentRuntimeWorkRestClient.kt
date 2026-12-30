package dev.kore.lanes.work

import dev.kore.lanes.sandboxask.AgentRuntimeCaller
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class AgentRuntimeWorkRestClient(
    private val baseUrl: String,
    private val client: HttpClient,
    private val requestTimeout: Duration,
) : TicketWorkPort {
    override fun give(caller: AgentRuntimeCaller, sandbox: String, requestId: String, ticket: Int, sha256: String): WorkAnswer =
        send(giveRequest(caller, sandbox, requestId, ticket, sha256), ::shown)

    override fun result(caller: AgentRuntimeCaller, sandbox: String): WorkAnswer =
        send(resultRequest(caller, sandbox), ::taken)

    internal fun giveRequest(caller: AgentRuntimeCaller, sandbox: String, requestId: String, ticket: Int, sha256: String): HttpRequest =
        base(caller, "/api/v1/agent-sandboxes/$sandbox/work")
            .header("Content-Type", "application/json")
            .header("Idempotency-Key", requestId)
            .POST(HttpRequest.BodyPublishers.ofString(giveBody(ticket, sha256)))
            .build()

    internal fun resultRequest(caller: AgentRuntimeCaller, sandbox: String): HttpRequest =
        base(caller, "/api/v1/agent-sandboxes/$sandbox/work/result").GET().build()

    internal fun giveBody(ticket: Int, sha256: String): String =
        MAPPER.writeValueAsString(linkedMapOf("ticket" to ticket, "sha256" to sha256))

    private fun base(caller: AgentRuntimeCaller, path: String): HttpRequest.Builder =
        HttpRequest.newBuilder(URI.create(baseUrl.trimEnd('/') + path))
            .header("Authorization", "Bearer ${caller.bearer}")
            .header("Accept", "application/json")
            .timeout(requestTimeout)

    private fun send(request: HttpRequest, answer: (String) -> WorkAnswer): WorkAnswer =
        try {
            val response = client.send(request, HttpResponse.BodyHandlers.ofString())
            if (response.statusCode() in 200..299) answer(response.body()) else refused(response.statusCode(), response.body())
        } catch (failure: IOException) {
            WorkAnswer.Refused(
                code = "ticket-work-unavailable",
                message = "Lanes did not reach agent-runtime at $baseUrl.",
                next = "Check the base URL and the service, then send the call again.",
            )
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            WorkAnswer.Refused(
                code = "ticket-work-unavailable",
                message = "The call to agent-runtime at $baseUrl was interrupted.",
                next = "Send the call again.",
            )
        }

    private fun shown(body: String): WorkAnswer {
        val node = objectOf(body)
        if (node == null || !node.path("ticket").isNumber) {
            return WorkAnswer.Refused("work-give-bad-answer", "agent-runtime answered a give with no ticket.", "Check the agent-runtime version, then send the give again.")
        }
        val state = node.path("state").asText("")
        val code = stringOf(node, "code")
        if (state in SHOWN_STATES) {
            return WorkAnswer.Shown(node.path("ticket").asInt(), state, stringOf(node, "digest"))
        }
        return WorkAnswer.Refused(
            code = code ?: "work-state-$state",
            message = "agent-runtime reports the ticket as $state with code ${code ?: "absent"}.",
            next = "Read the message, fix the cause, then send the give again with a new Idempotency-Key.",
        )
    }

    private fun taken(body: String): WorkAnswer {
        val node = objectOf(body)
        val digest = node?.let { stringOf(it, "digest") }
        if (node == null || digest == null || !node.path("ticket").isNumber) {
            return WorkAnswer.Refused("work-result-bad-answer", "agent-runtime answered a result with no ticket or digest.", "Check the agent-runtime version, then take the result again.")
        }
        return WorkAnswer.Taken(node.path("ticket").asInt(), digest, body)
    }

    private fun refused(status: Int, body: String): WorkAnswer.Refused {
        val node = objectOf(body)
        val code = node?.let { stringOf(it, "code") } ?: "agent-runtime-status-$status"
        val message = node?.let { stringOf(it, "message") } ?: "no message"
        val retry = node?.path("retry")?.asBoolean(false) == true
        return WorkAnswer.Refused(
            code = code,
            message = "agent-runtime answered status $status with code $code: $message",
            next = if (retry) "Send the call again with the same Idempotency-Key." else "Read the message, fix the cause, then send the call again.",
        )
    }

    private fun stringOf(node: JsonNode, name: String): String? = node.path(name).takeIf { it.isString }?.asString()

    private fun objectOf(body: String): JsonNode? =
        try {
            MAPPER.readTree(body).takeIf { it.isObject }
        } catch (failure: JacksonException) {
            null
        }

    companion object {
        val SHOWN_STATES = setOf("working", "waiting", "checked")
        private val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
