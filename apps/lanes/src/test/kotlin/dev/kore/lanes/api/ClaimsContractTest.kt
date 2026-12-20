package dev.kore.lanes.api

import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

class ClaimsContractTest {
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
    fun `offers POST claims, which answers 401 and 403`() {
        assertThat(dig("paths").asMap()).containsKey("/claims")
        assertThat(claimsPost()["responses"].asMap().keys).contains("401", "403")
    }

    @Test
    fun `returns the claim record with its seven fields on 201 and on 200`() {
        assertThat(dig("components", "schemas", "Claim", "required").asList())
            .containsExactlyInAnyOrder("key", "leaf", "sandbox", "role", "startedAt", "endedAt", "endReason")
        assertThat(schemaRef("201")).isEqualTo("#/components/schemas/Claim")
        assertThat(schemaRef("200")).isEqualTo("#/components/schemas/Claim")
    }

    @Test
    fun `names the three roles and the three ways a claim ends`() {
        assertThat(dig("components", "schemas", "Role", "enum").asList())
            .containsExactlyInAnyOrder("worker", "envoy", "lane-lead")
        assertThat(dig("components", "schemas", "EndReason", "enum").asList())
            .containsExactlyInAnyOrder(null, "merged", "given-back", "sandbox-gone")
    }

    @Test
    fun `names each error code and each eligibility reason`() {
        assertThat(dig("components", "schemas", "Error", "properties", "code", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(ERROR_CODES)
        assertThat(dig("components", "schemas", "EligibilityReason", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(ELIGIBILITY_REASONS)
    }

    @Test
    fun `gives every refusal the one error body with code, message and next`() {
        assertThat(dig("components", "schemas", "Error", "required").asList())
            .containsExactlyInAnyOrder("code", "message", "next")
        listOf("400", "401", "403", "409").forEach { status ->
            assertThat(schemaRef(status)).describedAs("error body of $status")
                .isEqualTo("#/components/schemas/Error")
        }
        assertThat(schemaRef("422")).isEqualTo("#/components/schemas/LeafNotEligibleError")
        assertThat(dig("components", "schemas", "LeafNotEligibleError", "allOf").asList()[0].asMap()["\$ref"])
            .isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `refuses an ineligible leaf with 422 and a reason field`() {
        val reasonField = dig("components", "schemas", "LeafNotEligibleError", "allOf")
            .asList()[1].asMap()["properties"].asMap()["reason"].asMap()
        assertThat(reasonField["\$ref"]).isEqualTo("#/components/schemas/EligibilityReason")
        assertThat(dig("components", "schemas", "LeafNotEligibleError", "allOf").asList()[1].asMap()["required"].asList())
            .containsExactly("reason")
    }

    @Test
    fun `defines the six scopes in the security part`() {
        val scopes = dig("components", "securitySchemes", "oauth2", "flows", "clientCredentials", "scopes").asMap()
        assertThat(scopes.keys).containsExactlyInAnyOrderElementsOf(SCOPES)
    }

    @Test
    fun `makes POST claims need the make-claim scope`() {
        val requirement = claimsPost()["security"].asList()[0].asMap()
        assertThat(requirement["oauth2"].asList()).containsExactly("make-claim")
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

    private fun claimsPost(): Map<String, Any?> = dig("paths", "/claims", "post").asMap()

    private fun schemaRef(status: String): String =
        claimsPost()["responses"].asMap()[status].asMap()["content"].asMap()["application/json"]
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
        const val CONTRACT_PATH = "api/claims.openapi.yaml"
        val HTTP_METHODS = setOf("get", "put", "post", "delete", "patch", "options", "head", "trace")
        val SCOPES = listOf("read", "set-weight", "order-queue", "write-request-state", "make-claim", "record-spend")
        val ERROR_CODES = listOf(
            "unauthorized", "forbidden", "bad-request", "claim-not-found",
            "leaf-already-claimed", "claim-already-ended", "leaf-not-eligible",
        )
        val ELIGIBILITY_REASONS = listOf(
            "issue-closed", "has-sub-issues", "has-open-blocker", "not-ready-for-agent",
            "pull-request-open", "request-closed", "request-steered",
        )

        fun loadContract(): Map<String, Any?> {
            val file = File(CONTRACT_PATH)
            check(file.isFile) { "No contract at ${file.absolutePath}. Write the OpenAPI file at $CONTRACT_PATH." }
            @Suppress("UNCHECKED_CAST")
            return Yaml().load<Any?>(file.readText()) as Map<String, Any?>
        }
    }
}
