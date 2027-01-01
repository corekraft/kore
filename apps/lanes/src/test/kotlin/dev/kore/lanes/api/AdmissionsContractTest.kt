package dev.kore.lanes.api

import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

class AdmissionsContractTest {
    private val document: Map<String, Any?> = loadContract()

    @Test
    fun `is a valid OpenAPI 3 document whose every reference resolves`() {
        assertThat(document["openapi"].toString()).startsWith("3.")
        assertThat(dig("info").asMap()).containsKeys("title", "version")
        operations().forEach { operation ->
            assertThat(operation.body["responses"].asMap())
                .describedAs("responses of ${operation.method} ${operation.path}")
                .isNotEmpty()
        }
        val unresolved = references(document).filterNot { resolves(it) }
        assertThat(unresolved).describedAs("references that name no component").isEmpty()
    }

    @Test
    fun `offers one path with PUT, GET and DELETE, which each answer 401 and 403`() {
        assertThat(operations().map { it.method to it.path })
            .containsExactlyInAnyOrder("put" to PATH, "get" to PATH, "delete" to PATH)
        operations().forEach { operation ->
            assertThat(operation.body["responses"].asMap().keys)
                .describedAs("statuses of ${operation.method}")
                .contains("401", "403")
        }
    }

    @Test
    fun `needs the scope admit for each operation`() {
        operations().forEach { operation ->
            assertThat(scopesOf(operation.method)).describedAs("scopes of ${operation.method}").containsExactly("admit")
        }
        val scopes = dig("components", "securitySchemes", "oauth2", "flows", "clientCredentials", "scopes").asMap()
        assertThat(scopes.keys).containsExactly("admit")
    }

    @Test
    fun `makes the caller send the whole shape to admit a sandbox`() {
        val request = operation("put")["requestBody"].asMap()
        assertThat(request["required"]).isEqualTo(true)
        val body = component(schemaRefOf(request))
        assertThat(body["required"].asList())
            .containsExactlyInAnyOrder("suborg", "product", "lane", "cpuMillis", "memoryMiB", "services", "attempt")
        val services = body["properties"].asMap()["services"].asMap()
        assertThat(services["type"]).isEqualTo("array")
        assertThat(services["items"].asMap()["type"]).isEqualTo("string")
    }

    @Test
    fun `takes cpu, memory and attempt as whole numbers of one or more`() {
        val properties = component(schemaRefOf(operation("put")["requestBody"].asMap()))["properties"].asMap()
        listOf("cpuMillis", "memoryMiB", "attempt").forEach { name ->
            val property = properties[name].asMap()
            assertThat(property["type"]).describedAs("type of $name").isEqualTo("integer")
            assertThat(property["minimum"]).describedAs("minimum of $name").isEqualTo(1)
        }
    }

    @Test
    fun `answers PUT and GET with start or wait and a reason`() {
        val answers = listOf("put", "get").map { schemaRefOf(response(it, "200")) }
        assertThat(answers.distinct()).hasSize(1)
        val answer = component(answers.first())
        assertThat(answer["required"].asList()).containsExactlyInAnyOrder("admission", "reason")
        assertThat(answer["properties"].asMap()["admission"].asMap()["enum"].asList())
            .containsExactlyInAnyOrder("start", "wait")
    }

    @Test
    fun `refuses a PUT of another shape for a held id with 409`() {
        val refusal = response("put", "409")
        assertThat(refusal["description"].toString()).contains("shape-conflict")
        assertThat(schemaRefOf(refusal)).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `names in the shape-conflict answer the attempt above which the call starts`() {
        val refusal = response("put", "409")
        assertThat(refusal["description"].toString())
            .contains("shape-conflict", "then send the call with an attempt above the one named in next")
    }

    @Test
    fun `starts a new admission for a PUT of a released id only with a higher attempt`() {
        assertThat(operation("put")["description"].toString())
            .contains("released id starts a new admission only with a higher attempt", "issues/8349")
        assertThat(operation("delete")["description"].toString()).contains("starts a new admission only with a higher attempt")
    }

    @Test
    fun `says the attempts stay only with a database store and a released row stays`() {
        assertThat(operation("put")["description"].toString())
            .contains(
                "Lanes keeps the attempts only while it uses a database and its store",
                "A released row stays in the store",
            )
            .doesNotContain("30 days")
    }

    @Test
    fun `answers 503 admission-store-unavailable on each route when the database is unavailable`() {
        listOf("put", "get", "delete").forEach { method ->
            val refusal = response(method, "503")
            assertThat(refusal["description"].toString())
                .describedAs("503 of $method")
                .contains("admission-store-unavailable")
            assertThat(schemaRefOf(refusal))
                .describedAs("error body of 503 on $method")
                .isEqualTo("#/components/schemas/Error")
        }
    }

    @Test
    fun `refuses a PUT of an attempt that Lanes already saw with 409 attempt-stale`() {
        val refusal = response("put", "409")
        assertThat(refusal["description"].toString()).contains("attempt-stale")
        assertThat(schemaRefOf(refusal)).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `answers GET of an unknown sandbox with 404`() {
        assertThat(response("get", "404")["description"].toString()).contains("admission-not-found")
    }

    @Test
    fun `releases a sandbox with 204 for the attempt it holds, and 204 also for an unknown id`() {
        assertThat(operation("delete")["responses"].asMap().keys).containsExactlyInAnyOrder("204", "400", "401", "403", "503")
        assertThat(response("delete", "204")["description"].toString()).contains("unknown", "older attempt")
    }

    @Test
    fun `makes the caller send the attempt of a DELETE as a required query parameter`() {
        val attempt = operation("delete")["parameters"].asList()
            .map { it.asMap() }
            .single { it["name"] == "attempt" }
        assertThat(attempt["in"]).isEqualTo("query")
        assertThat(attempt["required"]).isEqualTo(true)
        assertThat(attempt["schema"].asMap()["minimum"]).isEqualTo(1)
    }

    @Test
    fun `refuses a shape that is too large or a suborg that it does not support with 400`() {
        assertThat(response("put", "400")["description"].toString())
            .contains("shape-too-large", "suborg-unsupported")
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
                        .describedAs("error body of $status on ${operation.method}")
                        .isEqualTo("#/components/schemas/Error")
                }
        }
    }

    private data class Operation(val method: String, val path: String, val body: Map<String, Any?>)

    private fun operations(): List<Operation> =
        dig("paths").asMap().flatMap { (path, item) ->
            item.asMap().filterKeys { it in HTTP_METHODS }
                .map { (method, body) -> Operation(method, path, body.asMap()) }
        }

    private fun operation(method: String): Map<String, Any?> = dig("paths", PATH, method).asMap()

    private fun response(method: String, status: String): Map<String, Any?> =
        operation(method)["responses"].asMap()[status].asMap()

    private fun scopesOf(method: String): List<String> =
        operation(method)["security"].asList()[0].asMap()["oauth2"].asList().map { it.toString() }

    private fun schemaRefOf(body: Map<String, Any?>): String =
        body["content"].asMap()["application/json"].asMap()["schema"].asMap()["\$ref"].toString()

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
        const val CONTRACT_PATH = "api/admissions.openapi.yaml"
        const val PATH = "/admissions/{sandboxId}"
        val HTTP_METHODS = setOf("get", "put", "post", "delete", "patch", "options", "head", "trace")
        val ERROR_CODES = listOf(
            "unauthorized",
            "forbidden",
            "bad-request",
            "shape-too-large",
            "suborg-unsupported",
            "admission-not-found",
            "shape-conflict",
            "attempt-stale",
            "admission-store-unavailable",
        )

        fun loadContract(): Map<String, Any?> {
            val file = File(CONTRACT_PATH)
            check(file.isFile) { "No contract at ${file.absolutePath}. Write the OpenAPI file at $CONTRACT_PATH." }
            @Suppress("UNCHECKED_CAST")
            return Yaml().load<Any?>(file.readText()) as Map<String, Any?>
        }
    }
}
