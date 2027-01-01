package dev.kore.lanes.api

import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

class WeightsContractTest {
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
    fun `offers PUT weights by product, which answers 401 and 403`() {
        assertThat(operation("put", "/weights/{product}")["responses"].asMap().keys).contains("401", "403")
    }

    @Test
    fun `offers GET weights, which answers 401 and 403`() {
        assertThat(operation("get", "/weights")["responses"].asMap().keys).contains("401", "403")
    }

    @Test
    fun `answers 503 with the Error schema when GitHub did not give the issues of the open claims`() {
        val responses = operation("get", "/weights")["responses"].asMap()
        assertThat(responses.keys).contains("503")
        assertThat(schemaRefOf(responses["503"].asMap())).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `offers PUT slots, which answers 401 and 403`() {
        assertThat(operation("put", "/slots")["responses"].asMap().keys).contains("401", "403")
    }

    @Test
    fun `needs set-weight to set a weight or the slots, and read to list the weights and the slots`() {
        assertThat(scopesOf("put", "/weights/{product}")).containsExactly("set-weight")
        assertThat(scopesOf("get", "/weights")).containsExactly("read")
        assertThat(scopesOf("put", "/slots")).containsExactly("set-weight")
        assertThat(scopesOf("get", "/slots")).containsExactly("read")
    }

    @Test
    fun `takes a whole weight of zero or more, a reason and the version it starts from to set one product's weight`() {
        val body = component(requestSchemaRef("put", "/weights/{product}"))
        assertThat(body["required"].asList()).containsExactlyInAnyOrder("weight", "reason", "version")
        val weight = body["properties"].asMap()["weight"].asMap()
        assertThat(weight["type"]).isEqualTo("integer")
        assertThat(weight["minimum"]).isEqualTo(0)
        val version = body["properties"].asMap()["version"].asMap()
        assertThat(version["type"]).isEqualTo("integer")
        assertThat(version["minimum"]).isEqualTo(0)
    }

    @Test
    fun `takes an Idempotency-Key header of 1 to 64 characters to set one product's weight`() {
        val header = operation("put", "/weights/{product}")["parameters"].asList()
            .map { it.asMap() }
            .single { it["name"] == "Idempotency-Key" }
        assertThat(header["in"]).isEqualTo("header")
        assertThat(header["required"]).isEqualTo(true)
        assertThat(header["schema"].asMap()["minLength"]).isEqualTo(1)
        assertThat(header["schema"].asMap()["maxLength"]).isEqualTo(64)
    }

    @Test
    fun `says in the Idempotency-Key text that keys and versions last only until a restart`() {
        val header = operation("put", "/weights/{product}")["parameters"].asList()
            .map { it.asMap() }
            .single { it["name"] == "Idempotency-Key" }
        assertThat(header["description"].toString()).contains("keys and versions last only until a restart")
    }

    @Test
    fun `says in the 204 answer that a repeat of a completed key writes nothing`() {
        val response = operation("put", "/weights/{product}")["responses"].asMap()["204"].asMap()
        assertThat(response["description"].toString()).contains("Idempotency-Key").contains("writes nothing")
    }

    @Test
    fun `names the header and the reused-key cases in the 400 answer`() {
        val response = operation("put", "/weights/{product}")["responses"].asMap()["400"].asMap()
        assertThat(response["description"].toString()).contains("Idempotency-Key").contains("bad-request")
        assertThat(response["description"].toString()).contains("completed for another change")
    }

    @Test
    fun `names a product that is not a slug in the 400 answer`() {
        val response = operation("put", "/weights/{product}")["responses"].asMap()["400"].asMap()
        assertThat(response["description"].toString()).contains("not a slug").contains("bad-request")
    }

    @Test
    fun `answers 409 with the code version-stale when the version is not current`() {
        val response = operation("put", "/weights/{product}")["responses"].asMap()["409"].asMap()
        assertThat(response["description"].toString()).contains("version-stale")
        assertThat(schemaRefOf(response)).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `takes a total of zero or more, a reason and the version it starts from to set the slots`() {
        val body = component(requestSchemaRef("put", "/slots"))
        assertThat(body["required"].asList()).containsExactlyInAnyOrder("total", "reason", "version")
        val total = body["properties"].asMap()["total"].asMap()
        assertThat(total["type"]).isEqualTo("integer")
        assertThat(total["minimum"]).isEqualTo(0)
        val version = body["properties"].asMap()["version"].asMap()
        assertThat(version["type"]).isEqualTo("integer")
        assertThat(version["minimum"]).isEqualTo(0)
    }

    @Test
    fun `takes an Idempotency-Key header of 1 to 64 characters to set the slots`() {
        val header = operation("put", "/slots")["parameters"].asList()
            .map { it.asMap() }
            .single { it["name"] == "Idempotency-Key" }
        assertThat(header["in"]).isEqualTo("header")
        assertThat(header["required"]).isEqualTo(true)
        assertThat(header["schema"].asMap()["minLength"]).isEqualTo(1)
        assertThat(header["schema"].asMap()["maxLength"]).isEqualTo(64)
        assertThat(header["description"].toString()).contains("keys and versions last only until a restart")
    }

    @Test
    fun `says in the slots 204 answer that a repeat of a completed key writes nothing`() {
        val response = operation("put", "/slots")["responses"].asMap()["204"].asMap()
        assertThat(response["description"].toString()).contains("Idempotency-Key").contains("writes nothing")
    }

    @Test
    fun `names the header, the reused key, the total and the reason cases in the slots 400 answer`() {
        val description = operation("put", "/slots")["responses"].asMap()["400"].asMap()["description"].toString()
        assertThat(description).contains("Idempotency-Key")
        assertThat(description).contains("bad-request")
        assertThat(description).contains("completed for another change")
        assertThat(description).contains("total")
        assertThat(description).contains("reason-invalid")
        assertThat(description).contains("reason-refused")
    }

    @Test
    fun `answers 409 with the code version-stale when the slots version is not current`() {
        val response = operation("put", "/slots")["responses"].asMap()["409"].asMap()
        assertThat(response["description"].toString()).contains("version-stale")
        assertThat(schemaRefOf(response)).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `offers GET slots, which answers 401, 403 and 503`() {
        assertThat(operation("get", "/slots")["responses"].asMap().keys).contains("401", "403", "503")
    }

    @Test
    fun `says in the slots 503 answer that lanes-claims off answers not-enabled`() {
        val description = operation("get", "/slots")["responses"].asMap()["503"].asMap()["description"].toString()
        assertThat(description).contains("not-enabled").contains("lanes-claims")
    }

    @Test
    fun `lists the slots with total, usedByWorkers and version`() {
        val slots = dig("paths", "/slots", "get", "responses", "200", "content", "application/json", "schema").asMap()
        assertThat(slots["required"].asList()).containsExactlyInAnyOrder("total", "usedByWorkers", "version")
        val properties = slots["properties"].asMap()
        assertThat(properties["total"].asMap()["type"]).isEqualTo("integer")
        assertThat(properties["usedByWorkers"].asMap()["type"]).isEqualTo("integer")
        assertThat(properties["version"].asMap()["type"]).isEqualTo("integer")
    }

    @Test
    fun `lists each product with its product name, weight, share and realShare`() {
        val list = dig("paths", "/weights", "get", "responses", "200", "content", "application/json", "schema").asMap()
        assertThat(list["type"]).isEqualTo("array")
        val product = component(list["items"].asMap()["\$ref"].toString())
        assertThat(product["required"].asList()).containsExactlyInAnyOrder("product", "weight", "share", "realShare", "version")
        assertThat(product["properties"].asMap()["version"].asMap()["type"]).isEqualTo("integer")
        assertThat(product["properties"].asMap()["share"].asMap()["type"]).isEqualTo("number")
        assertThat(product["properties"].asMap()["realShare"].asMap()["type"]).isEqualTo("number")
    }

    @Test
    fun `refuses an invalid weight with 400 and the weight-invalid code`() {
        val response = operation("put", "/weights/{product}")["responses"].asMap()["400"].asMap()
        assertThat(response["description"].toString()).contains("weight-invalid")
        assertThat(schemaRefOf(response)).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `names each error code this contract returns`() {
        assertThat(dig("components", "schemas", "Error", "properties", "code", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(ERROR_CODES)
    }

    @Test
    fun `gives every refusal the one error body with code, message and next`() {
        assertThat(dig("components", "schemas", "Error", "required").asList())
            .containsExactlyInAnyOrder("code", "message", "next")
        operations().forEach { operation ->
            operation.body["responses"].asMap()
                .filterKeys { it.startsWith("4") }
                .forEach { (status, response) ->
                    assertThat(schemaRefOf(response.asMap()))
                        .describedAs("error body of $status on ${operation.method} ${operation.path}")
                        .isEqualTo("#/components/schemas/Error")
                }
        }
    }

    @Test
    fun `writes an audit entry with caller, at, before, after and reason`() {
        val entry = component("AuditEntry")
        assertThat(entry["required"].asList()).containsExactlyInAnyOrder("caller", "subject", "at", "before", "after", "reason")
        assertThat(entry["properties"].asMap().keys)
            .containsExactlyInAnyOrder("caller", "subject", "at", "before", "after", "reason")
    }

    @Test
    fun `defines the six scopes of the claims contract`() {
        val scopes = dig("components", "securitySchemes", "oauth2", "flows", "clientCredentials", "scopes").asMap()
        assertThat(scopes.keys).containsExactlyInAnyOrderElementsOf(SCOPES)
    }

    @Test
    fun `has no path or operation id with the text merge`() {
        val texts = operations().flatMap { listOf(it.path, it.body["operationId"].toString()) }
        assertThat(texts.filter { it.contains("merge", ignoreCase = true) }).isEmpty()
    }

    private data class Operation(val method: String, val path: String, val body: Map<String, Any?>)

    private fun operations(): List<Operation> =
        dig("paths").asMap().flatMap { (path, item) ->
            item.asMap().filterKeys { it in HTTP_METHODS }
                .map { (method, body) -> Operation(method, path, body.asMap()) }
        }

    private fun operation(method: String, path: String): Map<String, Any?> = dig("paths", path, method).asMap()

    private fun scopesOf(method: String, path: String): List<String> =
        operation(method, path)["security"].asList()[0].asMap()["oauth2"].asList().map { it.toString() }

    private fun requestSchemaRef(method: String, path: String): String =
        schemaRefOf(operation(method, path)["requestBody"].asMap())

    private fun schemaRefOf(response: Map<String, Any?>): String =
        response["content"].asMap()["application/json"].asMap()["schema"].asMap()["\$ref"].toString()

    private fun component(ref: String): Map<String, Any?> =
        dig("components", "schemas", ref.removePrefix("#/components/schemas/")).asMap()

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
        const val CONTRACT_PATH = "api/weights.openapi.yaml"
        val HTTP_METHODS = setOf("get", "put", "post", "delete", "patch", "options", "head", "trace")
        val SCOPES = listOf("read", "set-weight", "order-queue", "write-request-state", "make-claim", "record-spend")
        val ERROR_CODES = listOf(
            "unauthorized",
            "forbidden",
            "bad-request",
            "weight-invalid",
            "reason-invalid",
            "reason-refused",
            "version-stale",
            "credential-absent",
            "github-unavailable",
            "too-many-blockers",
            "issue-not-found",
            "not-enabled",
        )

        fun loadContract(): Map<String, Any?> {
            val file = File(CONTRACT_PATH)
            check(file.isFile) { "No contract at ${file.absolutePath}. Write the OpenAPI file at $CONTRACT_PATH." }
            @Suppress("UNCHECKED_CAST")
            return Yaml().load<Any?>(file.readText()) as Map<String, Any?>
        }
    }
}
