package dev.kore.agentruntime.api

import java.nio.file.Files
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class OpenApiFileTest {
    private val file: JsonNode =
        JsonMapper.builder().build().readTree(Files.readString(Path.of("openapi/agent-runtime.openapi.json")))

    private fun start(): JsonNode = file.path("paths").path("/api/v1/agent-sandboxes").path("post")

    private fun resolve(node: JsonNode): JsonNode =
        if (node.has("\$ref")) file.at(node.path("\$ref").asString().removePrefix("#")) else node

    @Test
    fun `the file holds the route POST api v1 agent-sandboxes`() {
        assertEquals("startAgentSandbox", start().path("operationId").asString())
    }

    @Test
    fun `the route lists the answers 201, 404, 410 and 429`() {
        val answers = start().path("responses").propertyNames()

        assertTrue(answers.containsAll(listOf("201", "404", "410", "429")), "The route lists only $answers.")
    }

    @Test
    fun `each refusal schema has the fields code, message, retry and detail`() {
        val refusals = file.path("paths").values()
            .flatMap { path -> path.values() }
            .flatMap { operation -> operation.path("responses").properties() }
            .filter { (status, _) -> status.toInt() >= 400 }

        assertTrue(refusals.isNotEmpty(), "The file has no refusal.")
        refusals.forEach { (status, response) ->
            val schema = resolve(resolve(response).path("content").path("application/json").path("schema"))
            val fields = listOf("code", "message", "retry", "detail")
            assertEquals(fields, schema.path("required").values().map { it.asString() }, "answer $status")
            assertEquals(fields, schema.path("properties").propertyNames().toList(), "answer $status")
        }
    }

    @Test
    fun `the file holds the four routes with their answers`() {
        val answers = file.path("paths").properties().flatMap { (path, operations) ->
            operations.properties().map { (verb, operation) ->
                "$verb $path" to operation.path("responses").propertyNames().toList()
            }
        }.toMap()

        val one = "/api/v1/agent-sandboxes/{id}"
        assertEquals(
            setOf("get /api/v1/agent-sandboxes", "post /api/v1/agent-sandboxes", "get $one", "delete $one"),
            answers.keys,
        )
        assertEquals(listOf("200", "400"), answers["get /api/v1/agent-sandboxes"])
        assertEquals(listOf("200", "404", "410"), answers["get $one"])
        assertEquals(listOf("200", "404", "409", "410"), answers["delete $one"])
    }
}
