package dev.kore.lanes.sandboxask

import dev.kore.lanes.work.AgentRuntimeBaseUrl
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class SandboxAskRestClient(
    private val baseUrl: String,
    private val client: HttpClient,
    private val requestTimeout: Duration,
    private val callerSource: AgentRuntimeCallerSource = AbsentAgentRuntimeCallerSource(),
) : SandboxAskPort {
    override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult {
        AgentRuntimeBaseUrl.refusalOf(baseUrl)?.let { return SandboxAskResult.Refused(it.code, it.message, it.next) }
        val caller = callerSource.caller() ?: return credentialAbsent()
        val httpRequest = buildRequest(key, request, caller)
        return try {
            val response = client.send(httpRequest, HttpResponse.BodyHandlers.ofString())
            when (response.statusCode()) {
                WAITING_STATUS -> waiting(response.body())
                in 200..299 -> sandboxOf(response.body())
                else -> refused(response.statusCode(), response.body())
            }
        } catch (failure: IOException) {
            unavailable("Lanes did not reach agent-runtime at $baseUrl to ask for a sandbox.")
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            unavailable("The call to agent-runtime at $baseUrl was interrupted.")
        }
    }

    override fun release(sandboxId: String): SandboxReleaseResult {
        AgentRuntimeBaseUrl.refusalOf(baseUrl)?.let { return SandboxReleaseResult.Refused(it.code, it.message, it.next) }
        val caller = callerSource.caller()
            ?: return SandboxReleaseResult.Refused(
                code = "credential-absent",
                message = "The agent-runtime token of the Lanes service client is absent (request(lanes): the Lanes service projects a ServiceAccount token for the realm platform), so Lanes cannot release sandbox $sandboxId.",
            )
        val request =
            HttpRequest.newBuilder(URI.create(baseUrl.trimEnd('/') + "$SANDBOXES_PATH/$sandboxId"))
                .header("Authorization", "Bearer ${caller.bearer}")
                .header("Accept", "application/json")
                .timeout(requestTimeout)
                .DELETE()
                .build()
        return try {
            val response = client.send(request, HttpResponse.BodyHandlers.ofString())
            if (response.statusCode() in 200..299) SandboxReleaseResult.Done
            else SandboxReleaseResult.Refused(
                code = "sandbox-release-refused",
                message = "agent-runtime answered status ${response.statusCode()} to DELETE $SANDBOXES_PATH/$sandboxId.",
            )
        } catch (failure: IOException) {
            SandboxReleaseResult.Refused(
                code = "sandbox-ask-unavailable",
                message = "Lanes did not reach agent-runtime at $baseUrl to release sandbox $sandboxId.",
            )
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            SandboxReleaseResult.Refused(
                code = "sandbox-ask-unavailable",
                message = "The call to release sandbox $sandboxId at $baseUrl was interrupted.",
            )
        }
    }

    internal fun buildRequest(key: String, request: SandboxAskRequest, caller: AgentRuntimeCaller): HttpRequest {
        val body = MAPPER.writeValueAsString(
            linkedMapOf(
                "suborg" to caller.suborg,
                "lane" to request.lane,
                "product" to request.product,
                "idea" to request.idea,
                "holder" to caller.callerId,
                "live" to request.live,
            ),
        )
        val builder = HttpRequest.newBuilder(URI.create(baseUrl.trimEnd('/') + SANDBOXES_PATH))
        builder.header("Authorization", "Bearer ${caller.bearer}")
        builder.header("Accept", "application/json")
        builder.header("Content-Type", "application/json")
        builder.header(REQUEST_KEY_HEADER, key)
        builder.timeout(requestTimeout)
        builder.POST(HttpRequest.BodyPublishers.ofString(body))
        return builder.build()
    }

    private fun waiting(body: String): SandboxAskResult {
        val node = readObject(body)
        val waitReason = node?.path("waitReason")?.asText("").orEmpty()
        val step = node?.path("step")?.asText("").orEmpty()
        return SandboxAskResult.Refused(
            code = "sandbox-waiting",
            message = "agent-runtime waits for capacity with waitReason $waitReason at step $step.",
            next = "Wait for capacity, then send the claim again with the same Idempotency-Key.",
        )
    }

    private fun sandboxOf(body: String): SandboxAskResult {
        val node = readObject(body)
            ?: return badAnswer("agent-runtime answered a sandbox with a body that is not JSON.")
        val id = node.path("id").asText("")
        if (id.isBlank()) {
            return badAnswer("agent-runtime answered a sandbox with no id.")
        }
        return SandboxAskResult.Done(id)
    }

    private fun refused(status: Int, body: String): SandboxAskResult {
        val error = parseError(body)
        val retryText = error.retry?.toString() ?: "absent"
        val described =
            "agent-runtime answered status $status to POST $SANDBOXES_PATH with code ${error.code}, " +
                "message ${error.message} and retry $retryText."
        return when {
            status == 401 || status == 403 ->
                SandboxAskResult.Refused(
                    code = "sandbox-token-refused",
                    message =
                        "agent-runtime answered status $status to POST $SANDBOXES_PATH with code ${error.code} and " +
                            "message ${error.message}. The agent-runtime token of the Lanes service client was refused.",
                    next =
                        "Ask identity-lead for the Lanes service token (request(lanes): the Lanes service projects a " +
                            "ServiceAccount token for the realm platform), then send the claim again with the same " +
                            "Idempotency-Key.",
                )
            status == 409 ->
                if (error.code == "REQUEST_KEY_CONFLICT") {
                    SandboxAskResult.Refused(
                        code = "sandbox-key-conflict",
                        message = error.message,
                        next = NEW_KEY_NEXT,
                    )
                } else {
                    SandboxAskResult.Refused(
                        code = "sandbox-ask-refused",
                        message = error.message,
                        next =
                            "Do the step that agent-runtime names, then send the claim again with the same " +
                                "Idempotency-Key.",
                    )
                }
            status == 404 && error.code == "STARTS_OFF" ->
                SandboxAskResult.Refused(
                    code = "sandbox-starts-off",
                    message = error.message,
                    next = "Turn the flags on as agent-runtime says, then send the claim again with the same Idempotency-Key.",
                )
            status == 502 && error.code == "ACTION_FAILED" ->
                SandboxAskResult.Refused(
                    code = "sandbox-action-failed",
                    message = error.message,
                    next = if (error.retry == false) NEW_KEY_NEXT else SAME_KEY_NEXT,
                )
            status in 400..499 ->
                SandboxAskResult.Refused(
                    code = "sandbox-ask-refused",
                    message = described,
                    next =
                        "Fix the cause that agent-runtime names, then send the claim again with a new Idempotency-Key.",
                )
            status in 500..599 ->
                SandboxAskResult.Refused(
                    code = "sandbox-ask-failed",
                    message = described,
                    next = if (error.retry == false) NEW_KEY_NEXT else SAME_KEY_NEXT,
                )
            else ->
                SandboxAskResult.Refused(
                    code = "sandbox-ask-failed",
                    message = described,
                    next = if (error.retry == false) NEW_KEY_NEXT else SAME_KEY_NEXT,
                )
        }
    }

    private fun parseError(body: String): RuntimeError {
        val node = readObject(body) ?: return RuntimeError("", "", null, null)
        val retryNode = node.get("retry")
        val retry =
            when {
                retryNode == null || retryNode.isNull -> null
                retryNode.isBoolean -> retryNode.asBoolean()
                else -> null
            }
        return RuntimeError(
            code = node.path("code").asText(""),
            message = node.path("message").asText(""),
            retry = retry,
            detail = node.get("detail"),
        )
    }

    private fun readObject(body: String): JsonNode? {
        val node = try {
            MAPPER.readTree(body)
        } catch (failure: JacksonException) {
            return null
        }
        return if (node.isObject) node else null
    }

    private fun credentialAbsent(): SandboxAskResult =
        SandboxAskResult.Refused(
            code = "credential-absent",
            message =
                "The agent-runtime token of the Lanes service client is absent (request(lanes): the Lanes service " +
                    "projects a ServiceAccount token for the realm platform), so Lanes cannot ask agent-runtime for a sandbox.",
            next =
                "Ask identity-lead for the Lanes service token, then send the claim again with the same Idempotency-Key.",
        )

    private fun unavailable(message: String): SandboxAskResult =
        SandboxAskResult.Refused(
            code = "sandbox-ask-unavailable",
            message = message,
            next = "Check the base URL and the service, then send the claim again with the same Idempotency-Key.",
        )

    private fun badAnswer(message: String): SandboxAskResult =
        SandboxAskResult.Refused(
            code = "sandbox-ask-bad-answer",
            message = message,
            next = "Check the agent-runtime version, then send the claim again with the same Idempotency-Key.",
        )

    private data class RuntimeError(
        val code: String,
        val message: String,
        val retry: Boolean?,
        val detail: JsonNode?,
    )

    private companion object {
        const val SANDBOXES_PATH = "/api/v1/agent-sandboxes"
        const val REQUEST_KEY_HEADER = "Idempotency-Key"
        const val WAITING_STATUS = 202
        const val SAME_KEY_NEXT = "Send the claim again with the same Idempotency-Key."
        const val NEW_KEY_NEXT = "Send the claim again with a new Idempotency-Key."
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
