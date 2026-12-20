package dev.kore.lanes.api

import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

class RequestsContractTest {
    private val document: Map<String, Any?> = loadContract()

    @Test
    fun `is a valid OpenAPI 3 document whose every reference resolves`() {
        assertThat(document["openapi"].toString()).startsWith("3.")
        operations().forEach { operation ->
            assertThat(operation.body["responses"].asMap())
                .describedAs("responses of ${operation.method} ${operation.path}")
                .isNotEmpty()
        }
        assertThat(references(document).filterNot { resolves(it) })
            .describedAs("references that name no component").isEmpty()
    }

    @Test
    fun `offers each request call, and each one answers 401 and 403`() {
        assertThat(operations().map { "${it.method} ${it.path}" }).containsAll(CALLS)
        CALLS.forEach { call ->
            assertThat(responsesOf(call)).describedAs("responses of $call").contains("401", "403")
        }
    }

    @Test
    fun `answers 404 for an unknown request, and 409 for a move that is not allowed`() {
        assertThat(responsesOf("get /requests/{key}")).contains("404")
        MOVES.forEach { move ->
            assertThat(responsesOf(move)).describedAs("responses of $move").contains("404", "409")
        }
    }

    @Test
    fun `gives each write call the write-request-state scope and each read call the read scope`() {
        WRITE_CALLS.forEach { call ->
            assertThat(scopesOf(call)).describedAs("scopes of $call").containsExactly("write-request-state")
        }
        READ_CALLS.forEach { call ->
            assertThat(scopesOf(call)).describedAs("scopes of $call").containsExactly("read")
        }
    }

    @Test
    fun `gives the request record its ten fields`() {
        assertThat(dig("components", "schemas", "Request", "properties").asMap().keys)
            .containsExactlyInAnyOrderElementsOf(RECORD_FIELDS)
    }

    @Test
    fun `names the six states and the four end reasons`() {
        assertThat(dig("components", "schemas", "RequestState", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(STATES)
        assertThat(dig("components", "schemas", "EndReason", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(END_REASONS)
    }

    @Test
    fun `accepts a request key of a product slug, a dash and a whole number, and refuses any other`() {
        val pattern = Regex(dig("components", "schemas", "RequestKey", "pattern").toString())
        assertThat(pattern.matches("lanes-requests-12")).isTrue()
        assertThat(pattern.matches("kore-1")).isTrue()
        assertThat(pattern.matches("12")).isFalse()
        assertThat(pattern.matches("kore")).isFalse()
        assertThat(pattern.matches("Kore-1")).isFalse()
        assertThat(pattern.matches("kore-one")).isFalse()
    }

    @Test
    fun `takes the body fields that each call names, and closes only with an end reason`() {
        assertRequired("post /requests", "CreateRequest", "title", "product", "sourceLink")
        assertRequired("post /requests/{key}/specced", "SpecRequest", "briefLink", "specIssue")
        assertRequired("post /requests/{key}/close", "CloseRequest", "reason")
        assertThat(dig("components", "schemas", "CloseRequest", "properties", "reason", "\$ref").toString())
            .isEqualTo("#/components/schemas/EndReason")
        assertThat(operationFor("post /requests/{key}/grilling").body["requestBody"]).isNull()
    }

    @Test
    fun `names the error codes request-not-found and state-move-invalid in the one error body`() {
        assertThat(dig("components", "schemas", "Error", "required").asList())
            .containsExactlyInAnyOrder("code", "message", "next")
        assertThat(dig("components", "schemas", "Error", "properties", "code", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(ERROR_CODES)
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

    private fun operationFor(call: String): Operation =
        operations().firstOrNull { "${it.method} ${it.path}" == call }
            ?: error("No operation $call in $CONTRACT_PATH. Add the path and its method to the paths of $CONTRACT_PATH.")

    private fun responsesOf(call: String): Set<String> =
        operationFor(call).body["responses"].asMap().keys

    private fun scopesOf(call: String): List<Any?> =
        operationFor(call).body["security"].asList()[0].asMap()["oauth2"].asList()

    private fun assertRequired(call: String, schema: String, vararg fields: String) {
        assertThat(dig("components", "schemas", schema, "required").asList())
            .describedAs("required fields of $schema")
            .containsExactlyInAnyOrder(*fields)
        val ref = operationFor(call).body["requestBody"].asMap()["content"].asMap()["application/json"]
            .asMap()["schema"].asMap()["\$ref"].toString()
        assertThat(ref).describedAs("body schema of $call").isEqualTo("#/components/schemas/$schema")
    }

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
        const val CONTRACT_PATH = "api/requests.openapi.yaml"
        val HTTP_METHODS = setOf("get", "put", "post", "delete", "patch", "options", "head", "trace")
        val CALLS = listOf(
            "post /requests",
            "get /requests",
            "get /requests/{key}",
            "post /requests/{key}/grilling",
            "post /requests/{key}/specced",
            "post /requests/{key}/close",
        )
        val MOVES = listOf("post /requests/{key}/grilling", "post /requests/{key}/specced", "post /requests/{key}/close")
        val WRITE_CALLS = listOf(
            "post /requests", "post /requests/{key}/grilling",
            "post /requests/{key}/specced", "post /requests/{key}/close",
        )
        val READ_CALLS = listOf("get /requests", "get /requests/{key}")
        val RECORD_FIELDS = listOf(
            "key", "title", "product", "sourceLink", "state", "stopTheLine",
            "steer", "endReason", "briefLink", "specIssue",
        )
        val STATES = listOf("received", "grilling", "specced", "delivering", "live", "closed")
        val END_REASONS = listOf("duplicate", "does-not-fit", "vetoed", "superseded")
        val ERROR_CODES = listOf("unauthorized", "forbidden", "bad-request", "request-not-found", "state-move-invalid")

        fun loadContract(): Map<String, Any?> {
            val file = File(CONTRACT_PATH)
            check(file.isFile) { "No contract at ${file.absolutePath}. Write the OpenAPI file at $CONTRACT_PATH." }
            @Suppress("UNCHECKED_CAST")
            return Yaml().load<Any?>(file.readText()) as Map<String, Any?>
        }
    }
}
