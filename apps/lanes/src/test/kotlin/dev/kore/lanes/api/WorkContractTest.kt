package dev.kore.lanes.api

import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

class WorkContractTest {
    private val document: Map<String, Any?> = loadContract()

    @Test
    fun `is a valid OpenAPI 3 document with the agent-runtime work endpoint`() {
        assertThat(document["openapi"].toString()).startsWith("3.")
        val paths = document["paths"].asMap()
        assertThat(paths.keys).contains("/api/v1/agent-sandboxes/{id}/work")
        assertThat(paths.keys).contains("/api/v1/agent-sandboxes/{id}/work/result")
    }

    @Test
    fun `offers POST to send a ticket to agent-runtime`() {
        val workPath = document["paths"].asMap()["/api/v1/agent-sandboxes/{id}/work"].asMap()
        assertThat(workPath).containsKey("post")

        val post = workPath["post"].asMap()
        assertThat(post["operationId"]).isEqualTo("sendTicketToAgentSandbox")
    }

    @Test
    fun `accepts a ticket number in the POST request body`() {
        val post = document["paths"].asMap()["/api/v1/agent-sandboxes/{id}/work"].asMap()["post"].asMap()
        val request = post["requestBody"].asMap()
        assertThat(request["required"]).isEqualTo(true)

        val schema = request["content"].asMap()["application/json"].asMap()["schema"].asMap()
        assertThat(schema["properties"].asMap().keys).containsExactly("ticket")
    }

    @Test
    fun `returns work state on 200 response`() {
        val post = document["paths"].asMap()["/api/v1/agent-sandboxes/{id}/work"].asMap()["post"].asMap()
        val response = post["responses"].asMap()["200"].asMap()

        val schema = response["content"].asMap()["application/json"].asMap()["schema"].asMap()
        assertThat(schema["properties"].asMap().keys)
            .containsExactlyInAnyOrder("ticket", "state", "code", "digest")
    }

    @Test
    fun `offers GET to retrieve ticket result`() {
        val resultPath = document["paths"].asMap()["/api/v1/agent-sandboxes/{id}/work/result"].asMap()
        assertThat(resultPath).containsKey("get")

        val get = resultPath["get"].asMap()
        assertThat(get["operationId"]).isEqualTo("getTicketResultFromAgentSandbox")
    }

    @Test
    fun `GET result offers 200 and 409 responses`() {
        val get = document["paths"].asMap()["/api/v1/agent-sandboxes/{id}/work/result"].asMap()["get"].asMap()
        val responses = get["responses"].asMap()

        assertThat(responses.keys).containsExactlyInAnyOrder("200", "401", "403", "404", "409", "410", "500", "502")
    }

    @Test
    fun `accepts platformToken security`() {
        val doc = document["security"].asList()
        assertThat(doc).isNotEmpty()
    }

    private fun loadContract(): Map<String, Any?> {
        val candidates = listOf(
            File("../agent-runtime/openapi/agent-runtime.openapi.json"),
            File("../../agent-runtime/openapi/agent-runtime.openapi.json"),
        )
        val file = candidates.first { it.isFile }
        val yaml = Yaml()
        return yaml.load(file.inputStream()) as Map<String, Any?>
    }

    private fun Any?.asMap(): Map<String, Any?> = this as Map<String, Any?>

    private fun Any?.asList(): List<Any?> = this as List<Any?>
}
