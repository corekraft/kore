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
    fun `names the GitHub refusal in the 503 answer of POST claims`() {
        val response = claimsPost()["responses"].asMap()["503"].asMap()
        assertThat(response["description"].toString())
            .contains("no-durable-store")
            .contains("GitHub")
            .contains("credential-absent")
        assertThat(schemaRef("503")).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `names each sandbox refusal in the 502 answer of POST claims`() {
        val response = claimsPost()["responses"].asMap()["502"].asMap()
        assertThat(response["description"].toString())
            .contains("sandbox-waiting")
            .contains("sandbox-token-refused")
            .contains("sandbox-starts-off")
            .contains("sandbox-action-failed")
            .contains("sandbox-ask-refused")
            .contains("sandbox-ask-failed")
            .contains("sandbox-ask-unavailable")
            .contains("sandbox-ask-bad-answer")
            .contains("agent-runtime-base-url-absent")
        assertThat(schemaRef("502")).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `describes the holder rule on POST claims and takes only leaf and role`() {
        val request = dig("components", "schemas", "MakeClaimRequest").asMap()
        assertThat(request["description"].toString()).contains("holder")
        assertThat(request["properties"].asMap().keys).containsExactlyInAnyOrder("leaf", "role")
        val ok = claimsPost()["responses"].asMap()["200"].asMap()["description"].toString()
        assertThat(ok).contains("same holder").contains("no second sandbox")
        val conflict = claimsPost()["responses"].asMap()["409"].asMap()["description"].toString()
        assertThat(conflict)
            .contains("leaf-already-claimed")
            .contains("request-id-reused")
            .contains("sandbox-key-conflict")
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

    @Test
    fun `gives each claim call its scope and its 401 and 403 responses`() {
        val calls = listOf(
            Call("post", "/claims", "make-claim"),
            Call("get", "/claims/{key}", "read"),
            Call("get", "/claims", "read"),
            Call("post", "/claims/{key}/give-back", "make-claim"),
            Call("post", "/claims/{key}/end", "write-request-state"),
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
    fun `offers GET claims by key, which returns one claim or 404 claim-not-found`() {
        assertThat(responseRef("get", "/claims/{key}", "200")).isEqualTo("#/components/schemas/Claim")
        assertThat(responseRef("get", "/claims/{key}", "404")).isEqualTo("#/components/schemas/Error")
        val parameters = operation("get", "/claims/{key}")["parameters"].asList().map { it.asMap() }
        assertThat(parameters.map { it["name"] to it["in"] }).containsExactly("key" to "path")
    }

    @Test
    fun `gives the claim key one shared component with its pattern and maximum length`() {
        val claimKey = dig("components", "schemas", "ClaimKey").asMap()
        assertThat(claimKey["type"]).isEqualTo("string")
        assertThat(claimKey["pattern"]).isEqualTo(CLAIM_KEY_PATTERN)
        assertThat(claimKey["maxLength"]).isEqualTo(12)
    }

    @Test
    fun `writes the claim key pattern once in the contract`() {
        assertThat(File(CONTRACT_PATH).readText().split(CLAIM_KEY_PATTERN).size - 1).isEqualTo(1)
    }

    @Test
    fun `refers the claim record and each claim key path to the shared ClaimKey component`() {
        assertThat(dig("components", "schemas", "Claim", "properties", "key", "\$ref"))
            .isEqualTo(CLAIM_KEY_REF)
        listOf("get" to "/claims/{key}", "post" to "/claims/{key}/give-back", "post" to "/claims/{key}/end")
            .forEach { (method, path) ->
                val keyParameter = operation(method, path)["parameters"].asList().map { it.asMap() }
                    .single { it["name"] == "key" }
                assertThat(keyParameter["schema"].asMap()["\$ref"])
                    .describedAs("key of $method $path").isEqualTo(CLAIM_KEY_REF)
            }
    }

    @Test
    fun `accepts the claim keys c-1 and c-4294967295 and refuses c-, x-1 and c-12345678901`() {
        val pattern = Regex(dig("components", "schemas", "ClaimKey", "pattern").toString())
        assertThat(listOf("c-1", "c-4294967295").filterNot { pattern.matches(it) }).isEmpty()
        assertThat(listOf("c-", "x-1", "c-12345678901").filter { pattern.matches(it) }).isEmpty()
    }

    @Test
    fun `offers GET claims with the open, product and leaf query, which answers 400 bad-request`() {
        val parameters = operation("get", "/claims")["parameters"].asList().map { it.asMap() }
        assertThat(parameters.map { it["name"] to it["in"] })
            .containsExactlyInAnyOrder("open" to "query", "product" to "query", "leaf" to "query")
        assertThat(responseRef("get", "/claims", "400")).isEqualTo("#/components/schemas/Error")
    }

    @Test
    fun `returns the claims of GET claims as a list under the field claims`() {
        assertThat(responseRef("get", "/claims", "200")).isEqualTo("#/components/schemas/ClaimList")
        assertThat(dig("components", "schemas", "ClaimList", "required").asList()).containsExactly("claims")
        assertThat(dig("components", "schemas", "ClaimList", "properties", "claims", "items", "\$ref").toString())
            .isEqualTo("#/components/schemas/Claim")
    }

    @Test
    fun `offers POST give-back with a reason, which answers 400, 404 and 409`() {
        assertThat(dig("components", "schemas", "GiveBackRequest", "required").asList()).containsExactly("reason")
        listOf("400", "404", "409").forEach { status ->
            assertThat(responseRef("post", "/claims/{key}/give-back", status))
                .describedAs("error body of $status").isEqualTo("#/components/schemas/Error")
        }
    }

    @Test
    fun `offers POST end with a reason of merged or sandbox-gone, which answers 400, 404 and 409`() {
        assertThat(dig("components", "schemas", "EndRequest", "properties", "reason", "enum").asList())
            .containsExactlyInAnyOrder("merged", "sandbox-gone")
        listOf("400", "404", "409").forEach { status ->
            assertThat(responseRef("post", "/claims/{key}/end", status))
                .describedAs("error body of $status").isEqualTo("#/components/schemas/Error")
        }
    }

    @Test
    fun `answers the new calls with the claim record on success`() {
        assertThat(responseRef("post", "/claims/{key}/give-back", "200")).isEqualTo("#/components/schemas/Claim")
        assertThat(responseRef("post", "/claims/{key}/end", "200")).isEqualTo("#/components/schemas/Claim")
    }

    @Test
    fun `lets POST give-back take the make-claim scope or the order-queue scope, as two alternatives`() {
        val alternatives = operation("post", "/claims/{key}/give-back")["security"].asList()
            .map { requirement -> requirement.asMap()["oauth2"].asList() }
        assertThat(alternatives).containsExactly(listOf("make-claim"), listOf("order-queue"))
    }

    @Test
    fun `answers 403 on POST give-back for a token that is neither the holder nor the envoy of the product`() {
        val forbidden = operation("post", "/claims/{key}/give-back")["responses"].asMap()["403"].asMap()["description"].toString()
        assertThat(forbidden).contains("holder").contains("envoy").contains("stays open")
    }

    @Test
    fun `limits the give-back reason to 1 to 200 characters and names the secret-form refusal on 400`() {
        val reason = dig("components", "schemas", "GiveBackRequest", "properties", "reason").asMap()
        assertThat(reason["minLength"]).isEqualTo(1)
        assertThat(reason["maxLength"]).isEqualTo(200)
        val badRequest = operation("post", "/claims/{key}/give-back")["responses"].asMap()["400"].asMap()["description"].toString()
        assertThat(badRequest).contains("token-like").contains("private path")
    }

    private data class Call(val method: String, val path: String, val scope: String)

    private data class Operation(val method: String, val path: String, val body: Map<String, Any?>)

    private fun operations(): List<Operation> =
        dig("paths").asMap().flatMap { (path, item) ->
            item.asMap().filterKeys { it in HTTP_METHODS }
                .map { (method, body) -> Operation(method, path, body.asMap()) }
        }

    private fun claimsPost(): Map<String, Any?> = dig("paths", "/claims", "post").asMap()

    private fun operation(method: String, path: String): Map<String, Any?> = dig("paths", path, method).asMap()

    private fun operationScopes(operation: Map<String, Any?>): List<Any?> =
        operation["security"].asList()[0].asMap()["oauth2"].asList()

    private fun responseRef(method: String, path: String, status: String): String =
        operation(method, path)["responses"].asMap()[status].asMap()["content"].asMap()["application/json"]
            .asMap()["schema"].asMap()["\$ref"].toString()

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
        const val CLAIM_KEY_PATTERN = "^c-[0-9]{1,10}\$"
        const val CLAIM_KEY_REF = "#/components/schemas/ClaimKey"
        val HTTP_METHODS = setOf("get", "put", "post", "delete", "patch", "options", "head", "trace")
        val SCOPES = listOf("read", "set-weight", "order-queue", "write-request-state", "make-claim", "record-spend")
        val ERROR_CODES = listOf(
            "unauthorized", "forbidden", "bad-request", "claim-not-found",
            "leaf-already-claimed", "claim-already-ended", "leaf-not-eligible",
            "request-id-reused", "no-durable-store",
            "not-enabled", "credential-absent", "github-unavailable", "too-many-blockers", "issue-not-found",
            "sandbox-waiting", "sandbox-token-refused", "sandbox-key-conflict", "sandbox-starts-off",
            "sandbox-action-failed", "sandbox-ask-refused", "sandbox-ask-failed",
            "sandbox-ask-unavailable", "sandbox-ask-bad-answer", "agent-runtime-base-url-absent",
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
