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

        val schema = component(schemaRefOf(request))
        assertThat(schema["properties"].asMap()["ticket"].asMap()["type"]).isEqualTo("integer")
    }

    @Test
    fun `returns work state on 200 response`() {
        val post = document["paths"].asMap()["/api/v1/agent-sandboxes/{id}/work"].asMap()["post"].asMap()
        val response = post["responses"].asMap()["200"].asMap()

        val schema = component(schemaRefOf(response))
        assertThat(schema["properties"].asMap().keys)
            .containsExactlyInAnyOrder("ticket", "state", "code", "digest")
    }

    @Test
    fun `accepts platformToken security`() {
        val doc = document["security"].asList()
        assertThat(doc).isNotEmpty()
    }

    private fun loadContract(): Map<String, Any?> {
        val repoRoot = java.nio.file.Paths.get("").toAbsolutePath()
        val file = File(repoRoot.toFile(), "apps/agent-runtime/openapi/agent-runtime.openapi.json")
        val yaml = Yaml()
        return yaml.load(file.inputStream()) as Map<String, Any?>
    }

    private fun schemaRefOf(obj: Any?): String {
        val map = obj.asMap()
        val content = map["content"].asMap()
        val json = content["application/json"].asMap()
        val schema = json["schema"].asMap()
        return schema["\$ref"].toString()
    }

    private fun component(ref: String): Map<String, Any?> {
        val path = ref.removePrefix("#/components/schemas/")
        return document["components"].asMap()["schemas"].asMap()[path].asMap()
    }

    private fun Any?.asMap(): Map<String, Any?> = this as Map<String, Any?>

    private fun Any?.asList(): List<Any?> = this as List<Any?>
}
