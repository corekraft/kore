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
    fun `names the error codes of the queues contract in the one error body`() {
        assertThat(dig("components", "schemas", "Error", "required").asList())
            .containsExactlyInAnyOrder("code", "message", "next")
        assertThat(dig("components", "schemas", "Error", "properties", "code", "enum").asList())
            .contains(
                "queue-foreign-leaf",
                "not-your-turn",
                "leaf-already-claimed",
                "leaf-product-changed",
                "request-id-reused",
                "no-durable-store",
                "version-stale",
                "credential-absent",
                "github-unavailable",
                "not-enabled",
                "too-many-blockers",
                "issue-not-found",
            )
    }

    @Test
    fun `refuses a leaf outside the product's queue with 422 queue-foreign-leaf`() {
        assertThat(responseRef("put", "/queues/{product}", "422")).isEqualTo("#/components/schemas/Error")
        assertThat(dig("paths", "/queues/{product}", "put", "responses", "422", "description").toString())
            .contains("queue-foreign-leaf")
    }

    @Test
    fun `answers 503 when Lanes cannot read the product label of a leaf`() {
        assertThat(responseRef("put", "/queues/{product}", "503")).isEqualTo("#/components/schemas/Error")
        val description = dig("paths", "/queues/{product}", "put", "responses", "503", "description").toString()
        assertThat(description)
            .contains("credential-absent", "github-unavailable", "not-enabled", "too-many-blockers", "issue-not-found")
    }

    @Test
    fun `answers 503 when Lanes cannot read the open leaves or the labels of the product`() {
        assertThat(responseRef("get", "/queues/{product}", "503")).isEqualTo("#/components/schemas/Error")
        val description = dig("paths", "/queues/{product}", "get", "responses", "503", "description").toString()
        assertThat(description)
            .contains("github-unavailable", "not-enabled", "too-many-blockers", "page-limit", "issue-not-found")
            .doesNotContain("credential-absent")
    }

    @Test
    fun `takes the ordered leaves, a reason and the version it starts from on PUT queues`() {
        val body = dig("paths", "/queues/{product}", "put", "requestBody", "content", "application/json", "schema")
            .asMap()["\$ref"].toString()
        assertThat(body).isEqualTo("#/components/schemas/OrderQueueRequest")
        assertThat(dig("components", "schemas", "OrderQueueRequest", "required").asList())
            .containsExactlyInAnyOrder("leaves", "reason", "version")
        val leaves = dig("components", "schemas", "OrderQueueRequest", "properties", "leaves").asMap()
        assertThat(leaves["type"]).isEqualTo("array")
        assertThat(leaves["items"].asMap()["type"]).isEqualTo("integer")
        val version = dig("components", "schemas", "OrderQueueRequest", "properties", "version").asMap()
        assertThat(version["type"]).isEqualTo("integer")
        assertThat(version["minimum"]).isEqualTo(0)
    }

    @Test
    fun `takes an Idempotency-Key header of 1 to 64 characters on PUT queues`() {
        val header = operation("put", "/queues/{product}")["parameters"].asList()
            .map { it.asMap() }
            .single { it["name"] == "Idempotency-Key" }
        assertThat(header["in"]).isEqualTo("header")
        assertThat(header["required"]).isEqualTo(true)
        assertThat(header["schema"].asMap()["minLength"]).isEqualTo(1)
        assertThat(header["schema"].asMap()["maxLength"]).isEqualTo(64)
        assertThat(header["description"].toString()).contains("keys and versions last only until a restart")
    }

    @Test
    fun `says in the 200 answer that a repeat of a completed key writes nothing`() {
        val response = operation("put", "/queues/{product}")["responses"].asMap()["200"].asMap()
        assertThat(response["description"].toString()).contains("Idempotency-Key").contains("writes nothing")
    }

    @Test
    fun `names the header and the reused-key cases in the 400 answer`() {
        val response = operation("put", "/queues/{product}")["responses"].asMap()["400"].asMap()
        assertThat(response["description"].toString()).contains("Idempotency-Key").contains("bad-request")
        assertThat(response["description"].toString()).contains("completed for another order")
    }

    @Test
    fun `answers 409 with the code version-stale when the version is not current`() {
        val response = operation("put", "/queues/{product}")["responses"].asMap()["409"].asMap()
        assertThat(response["description"].toString()).contains("version-stale")
        assertThat(responseRef("put", "/queues/{product}", "409")).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `answers GET queues with the queue of the product and its missing labels`() {
        assertThat(responseRef("get", "/queues/{product}", "200")).isEqualTo("#/components/schemas/QueueRead")
        assertThat(dig("components", "schemas", "QueueRead", "required").asList())
            .containsExactlyInAnyOrder("product", "leaves", "version", "missingLabels", "roundAgeSeconds")
        val version = dig("components", "schemas", "QueueRead", "properties", "version").asMap()
        assertThat(version["type"]).isEqualTo("integer")
        assertThat(version["minimum"]).isEqualTo(0)
    }

    @Test
    fun `names the age of the round in whole seconds on GET queues`() {
        val age = dig("components", "schemas", "QueueRead", "properties", "roundAgeSeconds").asMap()
        assertThat(age["type"]).isEqualTo("integer")
        assertThat(age["minimum"]).isEqualTo(0)
        assertThat(age["description"].toString()).contains("five minutes")
    }

    @Test
    fun `answers PUT queues with the stored order of the product`() {
        assertThat(responseRef("put", "/queues/{product}", "200")).isEqualTo("#/components/schemas/Queue")
        assertThat(dig("components", "schemas", "Queue", "required").asList())
            .containsExactlyInAnyOrder("product", "leaves", "version")
        assertThat(dig("components", "schemas", "Queue", "properties").asMap()).doesNotContainKey("missingLabels")
        val version = dig("components", "schemas", "Queue", "properties", "version").asMap()
        assertThat(version["type"]).isEqualTo("integer")
        assertThat(version["minimum"]).isEqualTo(0)
    }

    @Test
    fun `names the missing labels of each open leaf after the leaves`() {
        val list = dig("components", "schemas", "QueueRead", "properties", "missingLabels").asMap()
        assertThat(list["type"]).isEqualTo("array")
        assertThat(list["items"].asMap()["\$ref"]).isEqualTo("#/components/schemas/MissingLabel")
        assertThat(dig("components", "schemas", "MissingLabel", "required").asList())
            .containsExactlyInAnyOrder("issue", "missing")
        assertThat(dig("components", "schemas", "MissingLabel", "properties", "issue").asMap()["type"])
            .isEqualTo("integer")
        val missing = dig("components", "schemas", "MissingLabel", "properties", "missing").asMap()
        assertThat(missing["type"]).isEqualTo("array")
        assertThat(missing["items"].asMap()["enum"].asList()).containsExactly("shape", "rank")
    }

    @Test
    fun `takes an Idempotency-Key header of 1 to 64 characters on POST next-claim`() {
        val header = operation("post", "/next-claim")["parameters"].asList()
            .map { it.asMap() }
            .single { it["name"] == "Idempotency-Key" }
        assertThat(header["in"]).isEqualTo("header")
        assertThat(header["required"]).isEqualTo(true)
        assertThat(header["schema"].asMap()["minLength"]).isEqualTo(1)
        assertThat(header["schema"].asMap()["maxLength"]).isEqualTo(64)
        assertThat(header["description"].toString()).doesNotContain("restart")
    }

    @Test
    fun `refuses a next claim that is not this product's turn with 409 not-your-turn`() {
        val conflict = operation("post", "/next-claim")["responses"].asMap()["409"].asMap()
        assertThat(conflict["description"].toString())
            .contains("not-your-turn")
            .contains("leaf-already-claimed")
            .contains("skips claimed leaves")
            .contains("another holder holds the open claim of this sandbox")
            .contains("give-back")
            .contains("new Idempotency-Key")
            .contains("after the give-back")
            .contains("leaf-product-changed")
            .contains("skips leaves without the label of the product")
            .contains("request-id-reused")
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
        assertThat(responses["200"].asMap()["description"].toString())
            .contains("same holder already holds an open claim of this sandbox")
            .contains("another product")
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
    fun `names the keepalive comment and says the client ignores it and it has no id`() {
        val description = dig("paths", "/events/stream", "get", "responses", "200", "description").toString()
        assertThat(description)
            .contains("keepalive")
            .contains("A client ignores the comment and the comment has no id.")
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
