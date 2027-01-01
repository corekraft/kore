package dev.kore.lanes.api

import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

class LaneRecordsContractTest {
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
    fun `offers each lane record call with its operation id, scope and 401 and 403 responses`() {
        val calls = listOf(
            Call("get", "/lanes/{product}/record", "readLaneRecord", "read-lane-record"),
            Call("put", "/lanes/{product}/record", "updateLaneRecord", "write-lane-record"),
        )
        calls.forEach { call ->
            val operation = operation(call.method, call.path)
            assertThat(operation["operationId"]).describedAs("operationId of ${call.method} ${call.path}")
                .isEqualTo(call.operationId)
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
    fun `takes an Idempotency-Key header of 1 to 64 characters on PUT lane record`() {
        val header = operation("put", "/lanes/{product}/record")["parameters"].asList()
            .map { it.asMap() }
            .single { it["name"] == "Idempotency-Key" }
        assertThat(header["in"]).isEqualTo("header")
        assertThat(header["required"]).isEqualTo(true)
        assertThat(header["schema"].asMap()["minLength"]).isEqualTo(1)
        assertThat(header["schema"].asMap()["maxLength"]).isEqualTo(64)
        assertThat(header["description"].toString())
            .contains("keeps completed keys with their results in the database")
            .contains("versions are stored in the database")
            .doesNotContain("in memory")
    }

    @Test
    fun `takes brief and state as string or null with at least one of them and a version`() {
        val body = dig("paths", "/lanes/{product}/record", "put", "requestBody", "content", "application/json", "schema")
            .asMap()["\$ref"].toString()
        assertThat(body).isEqualTo("#/components/schemas/UpdateLaneRecord")
        val schema = dig("components", "schemas", "UpdateLaneRecord").asMap()
        assertThat(schema["required"].asList()).contains("version")
        val properties = schema["properties"].asMap()
        assertThat(properties.keys).containsExactlyInAnyOrder("brief", "state", "version")
        assertThat(properties["brief"].asMap()["type"]).isEqualTo(listOf("string", "null"))
        assertThat(properties["state"].asMap()["type"]).isEqualTo(listOf("string", "null"))
        assertThat(properties["version"].asMap()["type"]).isEqualTo("integer")
        assertThat(properties["version"].asMap()["minimum"]).isEqualTo(0)
        val eitherBriefOrState = schema["anyOf"].asList().map { it.asMap()["required"].asList() }
        assertThat(eitherBriefOrState).containsExactlyInAnyOrder(listOf("brief"), listOf("state"))
    }

    @Test
    fun `names each error code in the one error body`() {
        assertThat(dig("components", "schemas", "Error", "required").asList())
            .containsExactlyInAnyOrder("code", "message", "next")
        assertThat(dig("components", "schemas", "Error", "properties", "code", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(ERROR_CODES)
    }

    @Test
    fun `answers GET lane record with 200 LaneRecord, 404 lane-record-not-found and 503 no-durable-store`() {
        assertThat(responseRef("get", "/lanes/{product}/record", "200")).isEqualTo("#/components/schemas/LaneRecord")
        assertThat(responseRef("get", "/lanes/{product}/record", "404")).isEqualTo("#/components/schemas/Error")
        assertThat(description("get", "/lanes/{product}/record", "404"))
            .contains("lane-record-not-found")
            .contains("lanes-lane-records")
        assertThat(responseRef("get", "/lanes/{product}/record", "503")).isEqualTo("#/components/schemas/Error")
        assertThat(description("get", "/lanes/{product}/record", "503")).contains("no-durable-store")
    }

    @Test
    fun `answers PUT lane record with 200 LaneRecord and each refusal with its code`() {
        assertThat(responseRef("put", "/lanes/{product}/record", "200")).isEqualTo("#/components/schemas/LaneRecord")
        val errorStatuses = listOf("400", "401", "403", "409", "413", "503")
        errorStatuses.forEach { status ->
            assertThat(responseRef("put", "/lanes/{product}/record", status))
                .describedAs("error body of $status").isEqualTo("#/components/schemas/Error")
        }
        assertThat(operation("put", "/lanes/{product}/record")["responses"].asMap().keys).contains("404")
        assertThat(description("put", "/lanes/{product}/record", "404")).contains("lanes-lane-records")
        assertThat(description("put", "/lanes/{product}/record", "400"))
            .contains("bad-request")
            .contains("text-refused")
        assertThat(description("put", "/lanes/{product}/record", "409")).contains("version-stale")
        assertThat(description("put", "/lanes/{product}/record", "413")).contains("text-too-large")
        assertThat(description("put", "/lanes/{product}/record", "503")).contains("no-durable-store")
    }

    @Test
    fun `gives the LaneRecord its product, brief, state, recordedAt and version fields`() {
        val schema = dig("components", "schemas", "LaneRecord").asMap()
        assertThat(schema["required"].asList())
            .containsExactlyInAnyOrder("product", "brief", "state", "recordedAt", "version")
        val properties = schema["properties"].asMap()
        assertThat(properties.keys).containsExactlyInAnyOrder("product", "brief", "state", "recordedAt", "version")
        assertThat(properties["product"].asMap()["type"]).isEqualTo("string")
        assertThat(properties["brief"].asMap()["type"]).isEqualTo(listOf("string", "null"))
        assertThat(properties["state"].asMap()["type"]).isEqualTo(listOf("string", "null"))
        assertThat(properties["recordedAt"].asMap()["type"]).isEqualTo("string")
        assertThat(properties["recordedAt"].asMap()["format"]).isEqualTo("date-time")
        assertThat(properties["version"].asMap()["type"]).isEqualTo("integer")
        assertThat(properties["version"].asMap()["minimum"]).isEqualTo(0)
    }

    private data class Call(val method: String, val path: String, val operationId: String, val scope: String)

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

    private fun description(method: String, path: String, status: String): String =
        operation(method, path)["responses"].asMap()[status].asMap()["description"].toString()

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
        const val CONTRACT_PATH = "api/lane-records.openapi.yaml"
        val HTTP_METHODS = setOf("get", "put", "post", "delete", "patch", "options", "head", "trace")
        val ERROR_CODES = listOf(
            "unauthorized",
            "forbidden",
            "bad-request",
            "text-refused",
            "text-too-large",
            "version-stale",
            "lane-record-not-found",
            "no-durable-store",
        )

        fun loadContract(): Map<String, Any?> {
            val file = File(CONTRACT_PATH)
            check(file.isFile) { "No contract at ${file.absolutePath}. Write the OpenAPI file at $CONTRACT_PATH." }
            @Suppress("UNCHECKED_CAST")
            return Yaml().load<Any?>(file.readText()) as Map<String, Any?>
        }
    }
}
