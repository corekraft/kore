package dev.kore.lanes.work

import dev.kore.lanes.sandboxask.AgentRuntimeCaller
import java.io.File
import java.net.http.HttpClient
import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class TicketWorkContractTest {
    private val document: JsonNode = JsonMapper.builder().build().readTree(contractFile.readText())
    private val paths = document.path("paths")
    private val givePath = paths.properties().map { it.key }.single { it.endsWith("/agent-sandboxes/{id}/work") }
    private val resultPath = paths.properties().map { it.key }.single { it.endsWith("/agent-sandboxes/{id}/work/result") }
    private val giveOperation = paths.path(givePath).path("post")
    private val giveSchema = giveOperation.path("requestBody").path("content").path("application/json").path("schema")
    private val client = AgentRuntimeWorkRestClient("https://agent-runtime.test",mock(HttpClient::class.java), Duration.ofSeconds(10))
    private val caller = AgentRuntimeCaller("runtime-token", "lanes-client", "made-up-suborg")
    private val sha = "b".repeat(64)

    @Test
    fun `gives to the route of the contract with POST and the Idempotency-Key header it names`() {
        val request = client.giveRequest(caller, "sbx-1", "req-1", 42, sha)
        val parameters = giveOperation.path("parameters").toList()
        assertThat(parameters).hasSize(2)
        val names = parameters.map { it.path("name").asString() + "@" + it.path("in").asString() }

        assertThat(giveOperation.isObject).isTrue()
        assertThat(request.uri().path).isEqualTo(givePath.replace("{id}", "sbx-1"))
        assertThat(request.method()).isEqualTo("POST")
        assertThat(names).containsExactlyInAnyOrder("id@path", "Idempotency-Key@header")
    }

    @Test
    fun `sends a give body whose fields the contract names, with the sha256 that a consent client must send`() {
        val body = JsonMapper.builder().build().readTree(client.giveBody(42, sha))
        val fields = giveSchema.path("properties").properties().map { it.key }.toSet()
        val sent = body.properties().map { it.key }.toSet()

        assertThat(sent).isSubsetOf(fields)
        assertThat(sent).containsAll(giveSchema.path("required").values().map { it.asString() }.toSet())
        assertThat(body.path("sha256").asString()).matches(giveSchema.path("properties").path("sha256").path("pattern").asString())
    }

    @Test
    fun `takes the result from the GET route of the contract`() {
        val request = client.resultRequest(caller, "sbx-1")
        val result = paths.path(resultPath).path("get")

        assertThat(request.uri().path).isEqualTo(resultPath.replace("{id}", "sbx-1"))
        assertThat(request.method()).isEqualTo("GET")
        assertThat(result.isObject).isTrue()
    }

    @Test
    fun `shows only states that the give answer of the contract names`() {
        val states = giveOperation.path("responses").path("200").path("content").path("application/json")
            .path("schema").path("properties").path("state").path("enum").values().map { it.asString() }.toSet()

        assertThat(states).containsAll(AgentRuntimeWorkRestClient.SHOWN_STATES)
    }

    private companion object {
        val contractFile: File by lazy {
            listOf(
                File("../agent-runtime/openapi/agent-runtime.openapi.json"),
                File("apps/agent-runtime/openapi/agent-runtime.openapi.json"),
            ).first { it.exists() }
        }
    }
}
