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

    private fun refusalOf(path: String, method: String): String =
        file.path("paths").path(path).path(method).path("responses").path("403").path("description").asString()

    @Test
    fun `the 403 of the give names each cause that the consent refuses it for`() {
        val text = refusalOf("/api/v1/agent-sandboxes/{id}/work", "post")

        listOf(
            "not started yet",
            "has ended",
            "ticket limit",
            "request id was used",
            "count file",
            "stop file",
            "held by the sandbox but was not given under the consent",
        ).forEach { cause ->
            assertTrue(text.contains(cause), "The 403 of the give does not name the cause '$cause': $text")
        }
    }

    @Test
    fun `the 403 of the state and of the result name the unreadable stop file and count file`() {
        listOf(
            refusalOf("/api/v1/agent-sandboxes/{id}/work", "get"),
            refusalOf("/api/v1/agent-sandboxes/{id}/work/result", "get"),
        ).forEach { text ->
            assertTrue(text.contains("stop file") && text.contains("count file"), "The 403 does not name the stop and count files: $text")
        }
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
    fun `the shape names one grant in secrets behind the app grant flag, and no field takes a host or an address`() {
        val shape = schema("WorkloadShape").path("properties")
        val secrets = shape.path("secrets").path("description").asString()

        assertTrue("one grant" in secrets, secrets)
        assertTrue("agent-runtime.grants" in secrets, secrets)
        assertEquals(listOf("vcpu", "memoryGiB", "egress", "secrets", "timeLimitHours"), shape.propertyNames().toList())
    }

    @Test
    fun `the answer 422 of the start names the grant refusals TOO_MANY_GRANTS, UNKNOWN_GRANT and NO_IDENTITY_PORT`() {
        val description = start().path("responses").path("422").path("description").asString()

        listOf("TOO_MANY_GRANTS", "UNKNOWN_GRANT", "NO_IDENTITY_PORT").forEach { code ->
            assertTrue(code in description, "The answer 422 of the start does not name $code: $description")
        }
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
    fun `the answer 502 of the start names FILES_NOT_WRITTEN and says what retry means for it`() {
        val description = start().path("responses").path("502").path("description").asString()

        assertTrue("FILES_NOT_WRITTEN" in description, "The answer 502 does not name FILES_NOT_WRITTEN: $description")
        assertTrue("retry is true" in description, "The answer 502 does not say when retry is true: $description")
        assertTrue("retry is false" in description, "The answer 502 does not say when retry is false: $description")
    }

    @Test
    fun `the route POST work of a marked agent sandbox answers four fields and an optional path, and takes the ticket only`() {
        val route = file.path("paths").path("/api/v1/agent-sandboxes/{id}/work").path("post")
        val request = route.path("requestBody").path("content").path("application/json").path("schema")
        val answer = route.path("responses").path("200").path("content").path("application/json").path("schema")

        assertEquals("sendTicketToAgentSandbox", route.path("operationId").asString())
        assertEquals(listOf("ticket"), names(request.path("required")))
        assertEquals(listOf("ticket", "state", "code", "digest", "path"), answer.path("properties").propertyNames().toList())
        assertEquals(listOf("ticket", "state", "code", "digest"), names(answer.path("required")))
    }

    @Test
    fun `the answer 422 of the work route names the codes WORK_TICKET, WORK_SOURCE_SIZE and WORK_FILES`() {
        val description =
            file.path("paths").path("/api/v1/agent-sandboxes/{id}/work").path("post")
                .path("responses").path("422").path("description").asString()

        assertEquals(emptyList<String>(), listOf("WORK_TICKET", "WORK_SOURCE_SIZE", "WORK_FILES").filterNot { it in description })
    }

    @Test
    fun `the answer 422 of the work route names each cause of WORK_TICKET`() {
        val description =
            file.path("paths").path("/api/v1/agent-sandboxes/{id}/work").path("post")
                .path("responses").path("422").path("description").asString()

        assertEquals(
            emptyList<String>(),
            listOf("the ticket is not open", "the number is a pull request", "the author is not trusted").filterNot { it in description },
        )
    }

    @Test
    fun `the answer 409 of the work route names the code WORK_REFUSED`() {
        val description =
            file.path("paths").path("/api/v1/agent-sandboxes/{id}/work").path("post")
                .path("responses").path("409").path("description").asString()

        assertTrue("WORK_REFUSED" in description, description)
    }

    @Test
    fun `the state route GET work lists the answers 410 SANDBOX_EXPIRED, and 502 WORK_RELAY and ACTION_FAILED`() {
        val responses = file.path("paths").path("/api/v1/agent-sandboxes/{id}/work").path("get").path("responses")

        assertTrue("410" in responses.propertyNames(), "The state route lists no answer 410: ${responses.propertyNames()}")
        assertTrue("SANDBOX_EXPIRED" in responses.path("410").path("description").asString(), "The answer 410 does not name SANDBOX_EXPIRED.")
        val relay = responses.path("502").path("description").asString()
        assertTrue("WORK_RELAY" in relay && "ACTION_FAILED" in relay, "The answer 502 does not name WORK_RELAY and ACTION_FAILED: $relay")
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
        val description = start().path("responses").path("404").path("description").asString()

        assertTrue("STARTS_OFF" in description)
        assertTrue("the service started with starts off" in description, description)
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
                "$verb $path" to operation.path("responses").propertyNames().toList().sorted()
            }
        }.toMap()

        val one = "/api/v1/agent-sandboxes/{id}"
        assertEquals(
            setOf(
                "get /api/v1/agent-sandboxes",
                "post /api/v1/agent-sandboxes",
                "get $one",
                "delete $one",
                "post $one/suspend",
                "post $one/resume",
                "post $one/commands",
                "post $one/work",
                "get $one/work",
                "post $one/work/close",
                "get $one/work/result",
                "get $one/terminal",
                "get /api/v1/agent-sandboxes/owner-notices",
                "post /api/v1/consents/{number}/stop",
            ),
            answers.keys,
        )
        assertEquals(listOf("200", "400", "401", "403", "404", "409", "410", "500", "502", "503"), answers["get $one/work"])
        assertEquals(
            listOf("200", "400", "401", "403", "404", "409", "410", "422", "500", "502", "503"),
            answers["post $one/work"],
        )
        assertEquals(
            listOf("200", "400", "401", "403", "404", "409", "410", "500", "502", "503"),
            answers["post $one/work/close"],
        )
        assertEquals(listOf("200", "401", "403", "502", "503"), answers["get /api/v1/agent-sandboxes/owner-notices"])
        assertEquals(listOf("200", "400", "401", "403", "502", "503"), answers["get /api/v1/agent-sandboxes"])
        assertEquals(listOf("200", "401", "403", "404", "410", "502", "503"), answers["get $one"])
        assertEquals(listOf("200", "401", "403", "404", "409", "410", "502", "503"), answers["delete $one"])
        assertTrue("502" in answers.getValue("post /api/v1/agent-sandboxes"))
        listOf("suspend", "resume").forEach {
            assertEquals(
                listOf("200", "400", "401", "403", "404", "409", "410", "422", "502", "503"),
                answers["post $one/$it"],
            )
        }
        assertEquals(
            listOf("200", "400", "401", "403", "404", "409", "410", "422", "502", "503"),
            answers["post $one/commands"],
        )
        assertEquals(
            listOf("200", "401", "403", "404", "409", "410", "500", "502", "503"),
            answers["get $one/work/result"],
        )
        assertEquals(
            listOf("101", "400", "401", "403", "404", "409", "410", "422", "429", "502", "503"),
            answers["get $one/terminal"],
        )
    }

    @Test
    fun `the suspend and resume calls take a requestId and a runVersion, and answer the run state with its version`() {
        val call = schema("RunCallRequest")
        val answer = schema("SandboxRunState")

        assertEquals(listOf("requestId", "runVersion"), names(call.path("required")))
        assertEquals("integer", call.path("properties").path("runVersion").path("type").asString())
        assertEquals(listOf("id", "runState", "runVersion"), names(answer.path("required")))
        assertEquals("integer", answer.path("properties").path("runVersion").path("type").asString())
    }

    @Test
    fun `the view lists the run state and its version`() {
        val properties = schema("AgentSandbox").path("properties")

        assertEquals(listOf("RUNNING", "SUSPENDED"), names(properties.path("runState").path("enum")))
        assertEquals("integer", properties.path("runVersion").path("type").asString())
    }

    @Test
    fun `the owner notices route says that it answers no caller with the caller check off`() {
        val route = file.path("paths").path("/api/v1/agent-sandboxes/owner-notices").path("get")
        val text = route.path("responses").path("200").path("description").asString("")

        assertTrue("With the caller check off, the route gives no caller an answer." in text, text)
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

        assertEquals(14, routes.size)
        routes.forEach {
            val description = it.path("responses").path("401").path("description").asString("")
            assertTrue("CALLER_UNKNOWN" in description, "${it.path("operationId").asString()} lists no 401")
        }
    }

    @Test
    fun `each route lists the answer 503 KEY_SET_TIMEOUT, which exists only with the key set time limit on`() {
        val routes = file.path("paths").values().flatMap { it.values() }

        assertEquals(14, routes.size)
        routes.forEach {
            val description = it.path("responses").path("503").path("description").asString("")
            assertTrue("KEY_SET_TIMEOUT" in description, "${it.path("operationId").asString()} lists no 503")
            assertTrue(
                "only while the flag agent-runtime.key-set-time-limit is on" in description,
                "${it.path("operationId").asString()} does not say that its 503 needs the flag",
            )
        }
    }
}
