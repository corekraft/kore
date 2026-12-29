package dev.kore.lanes.api

import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

class QueuesContractTest {
    private val document: Map<String, Any?> = loadContract()

    @Test
    fun `is a valid OpenAPI 3 document whose every reference resolves`() {
        assertThat(document["openapi"].toString()).startsWith("3.")
        assertThat(dig("info").asMap()).containsKeys("title", "version")
        assertThat(dig("paths").asMap()).isNotEmpty()
        operations().forEach { operation ->
            assertThat(operation.body["responses"].asMap())
                .describedAs("responses of ${operation.method} ${operation.path}")
                .isNotEmpty()
        }
        val unresolved = references(document).filterNot { resolves(it) }
        assertThat(unresolved).describedAs("references that name no component").isEmpty()
    }

    @Test
    fun `offers each queue and claim call with its scope and its 401 and 403 responses`() {
        val calls = listOf(
            Call("put", "/queues/{product}", "order-queue"),
            Call("get", "/queues/{product}", "read"),
            Call("post", "/next-claim", "make-claim"),
            Call("get", "/events/stream", "read"),
        )
        calls.forEach { call ->
            val operation = operation(call.method, call.path)
            assertThat(operationScopes(operation)).describedAs("scopes of ${call.method} ${call.path}")
                .containsExactly(call.scope)
            assertThat(operation["responses"].asMap().keys).describedAs("responses of ${call.method} ${call.path}")
                .contains("401", "403")
        }
    }

    @Test
    fun `has no path or operation id with the text merge`() {
        val texts = operations().flatMap { listOf(it.path, it.body["operationId"].toString()) }
        assertThat(texts.filter { it.contains("merge", ignoreCase = true) }).isEmpty()
    }

    @Test
    fun `names the two new error codes in the one error body`() {
        assertThat(dig("components", "schemas", "Error", "required").asList())
            .containsExactlyInAnyOrder("code", "message", "next")
        assertThat(dig("components", "schemas", "Error", "properties", "code", "enum").asList())
            .contains("queue-foreign-leaf", "not-your-turn")
    }

    @Test
    fun `refuses a leaf outside the product's queue with 422 queue-foreign-leaf`() {
        assertThat(responseRef("put", "/queues/{product}", "422")).isEqualTo("#/components/schemas/Error")
        assertThat(dig("paths", "/queues/{product}", "put", "responses", "422", "description").toString())
            .contains("queue-foreign-leaf")
    }

    @Test
    fun `takes the ordered leaves and a reason on PUT queues`() {
        val body = dig("paths", "/queues/{product}", "put", "requestBody", "content", "application/json", "schema")
            .asMap()["\$ref"].toString()
        assertThat(body).isEqualTo("#/components/schemas/OrderQueueRequest")
        assertThat(dig("components", "schemas", "OrderQueueRequest", "required").asList())
            .containsExactlyInAnyOrder("leaves", "reason")
        val leaves = dig("components", "schemas", "OrderQueueRequest", "properties", "leaves").asMap()
        assertThat(leaves["type"]).isEqualTo("array")
        assertThat(leaves["items"].asMap()["type"]).isEqualTo("integer")
    }

    @Test
    fun `answers GET queues and PUT queues with the queue of the product`() {
        assertThat(responseRef("get", "/queues/{product}", "200")).isEqualTo("#/components/schemas/Queue")
        assertThat(responseRef("put", "/queues/{product}", "200")).isEqualTo("#/components/schemas/Queue")
        assertThat(dig("components", "schemas", "Queue", "required").asList())
            .containsExactlyInAnyOrder("product", "leaves")
    }

    @Test
    fun `refuses a next claim that is not this product's turn with 409 not-your-turn`() {
        val conflict = operation("post", "/next-claim")["responses"].asMap()["409"].asMap()
        assertThat(conflict["description"].toString()).contains("not-your-turn").contains("leaf-already-claimed")
        val schema = conflict["content"].asMap()["application/json"].asMap()["schema"].asMap()
        assertThat(schema["anyOf"].asList().map { it.asMap()["\$ref"] })
            .containsExactly("#/components/schemas/NotYourTurnError", "#/components/schemas/Error")
        val refusal = dig("components", "schemas", "NotYourTurnError", "allOf").asList()
        assertThat(refusal[0].asMap()["\$ref"]).isEqualTo("#/components/schemas/Error")
        val fields = refusal[1].asMap()
        assertThat(fields["required"].asList()).containsExactlyInAnyOrder("nextProduct", "waitFor")
        assertThat(fields["properties"].asMap()["waitFor"].asMap()["enum"].asList()).containsExactly("slot-free")
        assertThat(fields["properties"].asMap()["nextProduct"].asMap()["type"].asList())
            .containsExactlyInAnyOrder("string", "null")
    }

    @Test
    fun `grants a next claim with the claim record`() {
        assertThat(responseRef("post", "/next-claim", "201")).isEqualTo("#/components/schemas/Claim")
        assertThat(dig("components", "schemas", "Claim", "required").asList())
            .containsExactlyInAnyOrder("key", "leaf", "sandbox", "role", "startedAt", "endedAt", "endReason")
    }

    @Test
    fun `answers next-claim with 200, 404 and 503`() {
        val responses = operation("post", "/next-claim")["responses"].asMap()
        assertThat(responses).containsKeys("200", "201", "404", "409", "503")
        assertThat(responseRef("post", "/next-claim", "200")).isEqualTo("#/components/schemas/Claim")
        assertThat(responseRef("post", "/next-claim", "503")).isEqualTo("#/components/schemas/Error")
        assertThat(responses["404"].asMap()["description"].toString()).contains("lanes-weights")
        assertThat(responses["503"].asMap()["description"].toString())
            .contains("no-durable-store").contains("not-enabled").contains("GitHub")
        assertThat(dig("components", "schemas", "Error", "properties", "code", "enum").asList())
            .contains("leaf-already-claimed")
    }

    @Test
    fun `takes the product and the sandbox on POST next-claim`() {
        assertThat(dig("components", "schemas", "NextClaimRequest", "required").asList())
            .containsExactlyInAnyOrder("product", "sandbox")
    }

    @Test
    fun `streams the slot-free, wake and state-too-old events for one product`() {
        val parameters = operation("get", "/events/stream")["parameters"].asList().map { it.asMap() }
        val product = parameters.single { it["name"] == "product" }
        assertThat(product["in"]).isEqualTo("query")
        assertThat(product["required"]).isEqualTo(true)
        assertThat(dig("components", "schemas", "Event", "properties", "kind", "enum").asList())
            .containsExactlyInAnyOrder("slot-free", "wake", "state-too-old")
    }

    @Test
    fun `resumes the stream after the Last-Event-ID header`() {
        val parameters = operation("get", "/events/stream")["parameters"].asList().map { it.asMap() }
        val header = parameters.single { it["name"] == "Last-Event-ID" }
        assertThat(header["in"]).isEqualTo("header")
    }

    @Test
    fun `gives each event the id, kind, product, at and detail fields`() {
        assertThat(dig("components", "schemas", "Event", "required").asList())
            .containsExactlyInAnyOrder("id", "kind", "product", "at", "detail")
    }

    @Test
    fun `names the six scopes in the security part`() {
        val scopes = dig("components", "securitySchemes", "oauth2", "flows", "clientCredentials", "scopes").asMap()
        assertThat(scopes.keys).containsExactlyInAnyOrderElementsOf(SCOPES)
    }

    private data class Call(val method: String, val path: String, val scope: String)

    private data class Operation(val method: String, val path: String, val body: Map<String, Any?>)

    private fun operations(): List<Operation> =
        dig("paths").asMap().flatMap { (path, item) ->
            item.asMap().filterKeys { it in HTTP_METHODS }
                .map { (method, body) -> Operation(method, path, body.asMap()) }
        }

    private fun operation(method: String, path: String): Map<String, Any?> = dig("paths", path, method).asMap()

    private fun operationScopes(operation: Map<String, Any?>): List<Any?> =
        operation["security"].asList()[0].asMap()["oauth2"].asList()

    private fun responseRef(method: String, path: String, status: String): String =
        operation(method, path)["responses"].asMap()[status].asMap()["content"].asMap()["application/json"]
            .asMap()["schema"].asMap()["\$ref"].toString()

    private fun dig(vararg path: String): Any? = path.fold(document as Any?) { node, key -> node.asMap()[key] }

    private fun references(node: Any?): List<String> = when (node) {
        is Map<*, *> -> node.flatMap { (key, value) ->
            if (key == "\$ref") listOf(value.toString()) else references(value)
        }
        is List<*> -> node.flatMap { references(it) }
        else -> emptyList()
    }

    private fun resolves(ref: String): Boolean {
        if (!ref.startsWith("#/")) return false
        var node: Any? = document
        for (segment in ref.removePrefix("#/").split("/")) {
            node = (node as? Map<*, *>)?.get(segment) ?: return false
        }
        return true
    }

    private fun Any?.asMap(): Map<String, Any?> {
        val map = this as? Map<*, *>
            ?: error("The contract has no object where the test expects one. Add the missing key to $CONTRACT_PATH.")
        return map.entries.associate { (key, value) -> key.toString() to value }
    }

    private fun Any?.asList(): List<Any?> =
        (this as? List<*>)
            ?: error("The contract has no list where the test expects one. Add the missing list to $CONTRACT_PATH.")

    private companion object {
        const val CONTRACT_PATH = "api/queues.openapi.yaml"
        val HTTP_METHODS = setOf("get", "put", "post", "delete", "patch", "options", "head", "trace")
        val SCOPES = listOf("read", "set-weight", "order-queue", "write-request-state", "make-claim", "record-spend")

        fun loadContract(): Map<String, Any?> {
            val file = File(CONTRACT_PATH)
            check(file.isFile) { "No contract at ${file.absolutePath}. Write the OpenAPI file at $CONTRACT_PATH." }
            @Suppress("UNCHECKED_CAST")
            return Yaml().load<Any?>(file.readText()) as Map<String, Any?>
        }
    }
}
