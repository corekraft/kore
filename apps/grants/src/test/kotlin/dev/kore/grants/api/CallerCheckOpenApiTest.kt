package dev.kore.grants.api

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.io.File

class CallerCheckOpenApiTest {
    private val document: JsonNode = JsonMapper().readTree(File("openapi/grants.openapi.json"))

    @Test
    fun `each of the nine routes lists the 401 and the 503 answers of the caller check, as Problem`() {
        NINE_OPERATIONS.forEach { (path, method) ->
            val operation = operation(path, method)
            val codes = operation.at("/responses").propertyNames().toSet()

            assertTrue(codes.containsAll(setOf("401", "503"))) {
                "The answers of $method $path hold $codes. Add 401 and 503 to it in openapi/grants.openapi.json."
            }
            assertEquals("#/components/schemas/Problem", schemaRef(operation, "401"), "$method $path")
            assertEquals("#/components/schemas/Problem", schemaRef(operation, "503"), "$method $path")
        }
    }

    @Test
    fun `the 503 answer of each of the nine routes says that the caller can send the call again`() {
        NINE_OPERATIONS.forEach { (path, method) ->
            val answer = operation(path, method).at("/responses/503/description").asString()

            assertTrue(answer.contains("key set") && answer.contains("Send the call again")) {
                "The 503 answer of $method $path must say that Grants could not read the key set and that the caller can send the call again. Set its description in openapi/grants.openapi.json."
            }
        }
    }

    private fun operation(path: String, method: String): JsonNode {
        val node = document.at("/paths/${path.replace("/", "~1")}/$method")
        check(!node.isMissingNode) {
            "No operation $method $path in openapi/grants.openapi.json. Add it there, then run this test again."
        }
        return node
    }

    private fun schemaRef(operation: JsonNode, code: String): String =
        operation.at("/responses/$code/content/application~1problem+json/schema/\$ref").asString()

    private companion object {
        val NINE_OPERATIONS: List<Pair<String, String>> = listOf(
            "/api/v1/grant-requests" to "post",
            "/api/v1/grant-requests" to "get",
            "/api/v1/grant-requests/{id}" to "get",
            "/api/v1/grant-requests/{id}" to "delete",
            "/api/v1/grant-requests/{id}/decision" to "post",
            "/api/v1/grants" to "get",
            "/api/v1/grants/{id}/revoke" to "post",
            "/api/v1/approval-policies/{provider}/{service}" to "get",
            "/api/v1/approval-policies/{provider}/{service}" to "put",
        )
    }
}
