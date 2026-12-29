package dev.kore.lanes.sandboxask

import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

class SandboxAskRestClient(
    private val baseUrl: String,
    private val client: HttpClient,
) : SandboxAskPort {
    override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult {
        val httpRequest = buildRequest(key, request)
        return try {
            val response = client.send(httpRequest, HttpResponse.BodyHandlers.ofString())
            when (response.statusCode()) {
                in 200..299 -> sandboxOf(response.body())
                else -> refused(response.statusCode(), response.body())
            }
        } catch (failure: IOException) {
            SandboxAskResult.Refused(
                code = "sandbox-ask-unavailable",
                message = "Lanes did not reach agent-runtime at $baseUrl to ask for a sandbox. Check the base address and the service, then send the claim again with the same Idempotency-Key.",
            )
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            SandboxAskResult.Refused(
                code = "sandbox-ask-unavailable",
                message = "The call to agent-runtime at $baseUrl was interrupted. Send the claim again with the same Idempotency-Key.",
            )
        }
    }

    internal fun buildRequest(key: String, request: SandboxAskRequest): HttpRequest {
        val body = MAPPER.writeValueAsString(
            linkedMapOf(
                "suborg" to request.suborg,
                "lane" to request.lane,
                "product" to request.product,
                "idea" to request.idea,
                "holder" to request.holder,
                "live" to request.live,
            ),
        )
        val builder = HttpRequest.newBuilder(URI.create(baseUrl.trimEnd('/') + SANDBOXES_PATH))
        builder.header("Accept", "application/json")
        builder.header("Content-Type", "application/json")
        builder.header(REQUEST_KEY_HEADER, key)
        builder.timeout(Duration.ofSeconds(REQUEST_TIMEOUT_SECONDS))
        builder.POST(HttpRequest.BodyPublishers.ofString(body))
        return builder.build()
    }

    private fun sandboxOf(body: String): SandboxAskResult {
        val node = try {
            MAPPER.readTree(body)
        } catch (failure: JacksonException) {
            return badAnswer("agent-runtime answered a sandbox with a body that is not JSON.")
        }
        val id = node.path("id").asText("")
        if (id.isBlank()) {
            return badAnswer("agent-runtime answered a sandbox with no id. Check the agent-runtime version, then send the claim again with the same Idempotency-Key.")
        }
        return SandboxAskResult.Done(id)
    }

    private fun refused(status: Int, body: String): SandboxAskResult {
        val code = try {
            MAPPER.readTree(body).path("code").asText("")
        } catch (failure: JacksonException) {
            ""
        }
        val detail = if (code.isBlank()) "" else " with the code $code"
        return SandboxAskResult.Refused(
            code = if (code.isBlank()) "sandbox-ask-refused" else code,
            message = "agent-runtime answered status $status to POST $SANDBOXES_PATH$detail. Check the agent-runtime service and its flags, then send the claim again with the same Idempotency-Key.",
        )
    }

    private fun badAnswer(message: String): SandboxAskResult =
        SandboxAskResult.Refused(code = "sandbox-ask-bad-answer", message = message)

    private companion object {
        const val SANDBOXES_PATH = "/api/v1/agent-sandboxes"
        const val REQUEST_KEY_HEADER = "Idempotency-Key"
        const val REQUEST_TIMEOUT_SECONDS = 120L
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
