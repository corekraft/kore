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

    private fun schema(name: String): JsonNode = file.path("components").path("schemas").path(name)

    private fun names(node: JsonNode): List<String> = node.values().map { it.asString() }

    @Test
    fun `the start request takes a preset or a shape and keeps the field live`() {
        val request = schema("StartRequest")
        val properties = request.path("properties")

        assertEquals("string", properties.path("preset").path("type").asString())
        assertEquals(
            listOf("vcpu", "memoryGiB", "egress", "secrets", "timeLimitHours"),
            resolve(properties.path("shape")).path("properties").propertyNames().toList(),
        )
        assertEquals(listOf("preset", "shape"), names(request.path("not").path("required")))
        assertEquals("boolean", properties.path("live").path("type").asString())
        assertTrue("live" in names(request.path("required")), "The field live is not required.")
        assertEquals("array", properties.path("services").path("type").asString())
    }

    @Test
    fun `the start route lists the answers 201, 202, 400, 404, 409, 410, 422 and 429`() {
        val answers = start().path("responses").propertyNames()

        assertTrue(
            answers.containsAll(listOf("201", "202", "400", "404", "409", "410", "422", "429")),
            "The route lists only $answers.",
        )
    }

    @Test
    fun `the view lists the five values of step`() {
        assertEquals(
            listOf("waiting", "granting", "provisioning", "ready", "ended"),
            names(schema("AgentSandbox").path("properties").path("step").path("enum")),
        )
    }

    @Test
    fun `the view says that signInEnd can be null, as an unmarked agent sandbox has none`() {
        val signInEnd = schema("AgentSandbox").path("properties").path("signInEnd")

        assertEquals(listOf("string", "null"), names(signInEnd.path("type")))
    }

    @Test
    fun `the answer 404 of a start names the code STARTS_OFF`() {
        assertTrue("STARTS_OFF" in start().path("responses").path("404").path("description").asString())
    }

    @Test
    fun `the answer 422 of a suspend says that suspend can be off`() {
        val suspend = file.path("paths").path("/api/v1/agent-sandboxes/{id}/suspend").path("post")

        assertTrue("suspend is off" in suspend.path("responses").path("422").path("description").asString())
    }

    @Test
    fun `the answer 422 names each code of a refused shape`() {
        val description = start().path("responses").path("422").path("description").asString()
        val codes = listOf(
            "SHAPE_OVER_LIMIT",
            "BAD_GRANT_NAME",
            "UNKNOWN_PRESET",
            "PRESET_AND_SHAPE",
            "SHAPE_FIELD_NOT_APPLIED",
        )

        assertEquals(emptyList<String>(), codes.filterNot { it in description })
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
    fun `the file holds the routes with their answers`() {
        val answers = file.path("paths").properties().flatMap { (path, operations) ->
            operations.properties().map { (verb, operation) ->
                "$verb $path" to operation.path("responses").propertyNames().toList()
            }
        }.toMap()

        val one = "/api/v1/agent-sandboxes/{id}"
        assertEquals(
            setOf(
                "get /api/v1/agent-sandboxes",
                "post /api/v1/agent-sandboxes",
                "get /api/v1/agent-sandboxes/owner-notices",
                "get $one",
                "delete $one",
                "post $one/suspend",
                "post $one/resume",
                "post $one/commands",
                "get $one/terminal",
            ),
            answers.keys,
        )
        assertEquals(listOf("200", "400", "401", "403", "502"), answers["get /api/v1/agent-sandboxes"])
        assertEquals(listOf("200", "401", "403", "404", "410", "502"), answers["get $one"])
        assertEquals(listOf("200", "401", "403", "404", "409", "410", "502"), answers["delete $one"])
        assertTrue("502" in answers.getValue("post /api/v1/agent-sandboxes"))
        listOf("suspend", "resume").forEach {
            assertEquals(listOf("200", "401", "403", "404", "409", "410", "422", "502"), answers["post $one/$it"])
        }
        assertEquals(
            listOf("200", "400", "401", "403", "404", "409", "410", "422", "502"),
            answers["post $one/commands"],
        )
        assertEquals(
            listOf("101", "400", "401", "403", "404", "409", "410", "422", "429", "502", "503"),
            answers["get $one/terminal"],
        )
    }

    @Test
    fun `the terminal route names the codes of the person`() {
        val terminal = file.path("paths").path("/api/v1/agent-sandboxes/{id}/terminal").path("get")
        val codes = mapOf(
            "403" to listOf("NOT_THE_HOLDER", "SANDBOX_MARKED", "SANDBOX_NOT_MARKED", "PERSON_REFUSED"),
            "409" to listOf("SANDBOX_NOT_HELD", "PERSON_TERMINAL_OPEN"),
            "503" to listOf("AUDIT_NOT_WRITTEN"),
        )

        val missing = codes.flatMap { (status, names) ->
            val text = terminal.path("responses").path(status).path("description").asString("")
            names.filterNot { it in text }.map { "$status $it" }
        }

        assertEquals(emptyList<String>(), missing)
    }

    @Test
    fun `the file names no engine and no tool of an operator`() {
        val text = file.toString().lowercase()

        assertEquals(emptyList<String>(), listOf("substrate", "kubectl", "actor").filter { it in text })
    }

    @Test
    fun `each route lists the answer 401 CALLER_UNKNOWN`() {
        val routes = file.path("paths").values().flatMap { it.values() }

        assertEquals(9, routes.size)
        routes.forEach {
            val description = it.path("responses").path("401").path("description").asString("")
            assertTrue("CALLER_UNKNOWN" in description, "${it.path("operationId").asString()} lists no 401")
        }
    }

    @Test
    fun `each route names the codes that refuse the person and a marked agent sandbox`() {
        val all = "/api/v1/agent-sandboxes"
        val one = "$all/{id}"
        val notThePerson = listOf("PERSON_NOT_ALLOWED")
        val codes = mapOf(
            Triple(all, "get", "403") to notThePerson,
            Triple(all, "post", "403") to notThePerson + "HOLDER_FORBIDDEN",
            Triple("$all/owner-notices", "get", "403") to notThePerson,
            Triple(one, "get", "403") to listOf("PERSON_REFUSED", "SANDBOX_NOT_MARKED"),
            Triple(one, "delete", "403") to notThePerson,
            Triple("$one/suspend", "post", "403") to notThePerson,
            Triple("$one/resume", "post", "403") to notThePerson,
            Triple("$one/commands", "post", "403") to notThePerson + "NOT_THE_HOLDER" + "SANDBOX_MARKED",
            Triple("$one/terminal", "get", "403") to
                listOf("NOT_THE_HOLDER", "SANDBOX_MARKED", "SANDBOX_NOT_MARKED", "PERSON_REFUSED"),
            Triple("$one/terminal", "get", "409") to listOf("SANDBOX_NOT_HELD", "PERSON_TERMINAL_OPEN"),
            Triple("$one/terminal", "get", "503") to listOf("AUDIT_NOT_WRITTEN"),
        )

        val missing = codes.flatMap { (answer, names) ->
            val (path, verb, status) = answer
            val text = file.path("paths").path(path).path(verb).path("responses").path(status)
                .path("description").asString("")
            names.filterNot { it in text }.map { "$verb $path $status $it" }
        }

        assertEquals(emptyList<String>(), missing)
    }
}
