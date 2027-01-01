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
        AgentRuntimeBaseUrl.refusalOf(baseUrl)
            ?: send(giveRequest(caller, sandbox, requestId, ticket, sha256), GIVE_RETRY, GIVE_NEXT) { shown(it, ticket) }

    override fun result(caller: AgentRuntimeCaller, sandbox: String, ticket: Int): WorkAnswer =
        AgentRuntimeBaseUrl.refusalOf(baseUrl)
            ?: send(resultRequest(caller, sandbox), RESULT_RETRY, TAKE_NEXT) { taken(it, ticket) }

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

    private fun send(request: HttpRequest, retry: String, withoutRetry: String, answer: (String) -> WorkAnswer): WorkAnswer =
        try {
            val response = client.send(request, HttpResponse.BodyHandlers.ofString())
            if (response.statusCode() in 200..299) {
                answer(response.body())
            } else {
                refused(response.statusCode(), response.body(), retry, withoutRetry)
            }
        } catch (failure: IOException) {
            WorkAnswer.Refused(
                code = "ticket-work-unavailable",
                message = "Lanes did not reach agent-runtime at $baseUrl.",
                next = "Check the base URL and the service. $retry",
            )
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            WorkAnswer.Refused(
                code = "ticket-work-unavailable",
                message = "The call to agent-runtime at $baseUrl was interrupted.",
                next = retry,
            )
        }

    private fun shown(body: String, asked: Int): WorkAnswer {
        val node = objectOf(body)
        if (node == null || !node.path("ticket").isNumber) {
            return WorkAnswer.Refused("work-give-bad-answer", "agent-runtime answered a give with no ticket.", "Check the agent-runtime version, then send the same give again with the same Idempotency-Key.")
        }
        if (node.path("ticket").asInt() != asked) {
            return WorkAnswer.Refused(
                code = "work-give-wrong-ticket",
                message = "agent-runtime answered the give of ticket $asked with another ticket, so Lanes shows no answer of it.",
                next = OWNER_NEXT,
            )
        }
        val state = node.path("state").asText("")
        val code = stringOf(node, "code")
        if (state in SHOWN_STATES) {
            return WorkAnswer.Shown(node.path("ticket").asInt(), state, stringOf(node, "digest"))
        }
        return WorkAnswer.Refused(
            code = code ?: "work-state-$state",
            message = "agent-runtime reports the ticket as $state with code ${code ?: "absent"}.",
            next = when (code) {
                WORK_NOT_STARTED -> GIVE_RETRY
                RESULT_SECRET -> SECRET_NEXT
                else -> ENDED_NEXT
            },
        )
    }

    private fun taken(body: String, asked: Int): WorkAnswer {
        val node = objectOf(body)
        val digest = node?.let { stringOf(it, "digest") }
        if (node == null || digest == null || !node.path("ticket").isNumber) {
            return WorkAnswer.Refused("work-result-bad-answer", "agent-runtime answered a result with no ticket or digest.", "Check the agent-runtime version, then take the result again.")
        }
        if (node.path("ticket").asInt() != asked) {
            return WorkAnswer.Refused(
                code = "work-result-wrong-ticket",
                message = "agent-runtime answered the result with another ticket than ticket $asked, so Lanes shows no result of it.",
                next = OWNER_NEXT,
            )
        }
        return WorkAnswer.Taken(node.path("ticket").asInt(), digest, body)
    }

    private fun refused(status: Int, body: String, retry: String, withoutRetry: String): WorkAnswer.Refused {
        val node = objectOf(body)
        val code = node?.let { stringOf(it, "code") } ?: "agent-runtime-status-$status"
        val message = node?.let { stringOf(it, "message") } ?: "no message"
        val retryAsked = node?.path("retry")?.asBoolean(false) == true
        return WorkAnswer.Refused(
            code = code,
            message = "agent-runtime answered status $status with code $code: $message",
            next = when {
                code == WORK_SECRET -> SECRET_NEXT
                retryAsked -> retry
                else -> withoutRetry
            },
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
        private const val WORK_NOT_STARTED = "WORK_NOT_STARTED"
        private const val RESULT_SECRET = "RESULT_SECRET"
        private const val WORK_SECRET = "WORK_SECRET"
        private const val GIVE_RETRY = "Send the same give again with the same Idempotency-Key. agent-runtime counts it once."
        private const val ENDED_NEXT =
            "This ticket ends in this state, and a give of this ticket number returns this state again. " +
                "To go on, the person who holds the agent sandbox closes the red ticket with " +
                "POST /api/v1/agent-sandboxes/{id}/work/close and the body {\"ticket\": N}. " +
                "That route needs the flag agent-runtime.ticket-work-repeat. Then give another ticket of the queue."
        private const val SECRET_NEXT = "End the agent sandbox, then end the session in the account settings."
        private const val GIVE_NEXT = "Read the message and fix the cause. Then send the same give again with the same Idempotency-Key."
        private const val RESULT_RETRY = "Take the result again."
        private const val TAKE_NEXT = "Read the message and fix the cause. Then take the result again."
        private const val OWNER_NEXT = "Ask agent-runtime-lead what agent-runtime holds for this sandbox."
        private val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
