package dev.kore.grants.api

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.io.File

class WorkerIdentityOpenApiTest {
    private val document: JsonNode = JsonMapper().readTree(File("openapi/grants.openapi.json"))

    @Test
    fun `the file lists the three worker identity operations with the answers that the routes give, and the caller answers`() {
        val issue = operation("/api/v1/worker-identities", "post")
        assertEquals("issueWorkerIdentity", issue.text("operationId"))
        assertEquals(setOf("200", "201", "400", "401", "403", "409", "422", "503"), responseCodes(issue)) {
            "The answers of issueWorkerIdentity must hold 401, 403 and 503 for the caller. Add them to openapi/grants.openapi.json."
        }
        assertEquals("#/components/schemas/WorkerIdentity", schemaRef(issue, "201"))
        assertEquals("#/components/schemas/WorkerIdentity", schemaRef(issue, "200"))
        assertEquals("#/components/schemas/Problem", schemaRef(issue, "400"))
        assertEquals("#/components/schemas/Problem", schemaRef(issue, "401"))
        assertEquals("#/components/schemas/Problem", schemaRef(issue, "403"))
        assertEquals("#/components/schemas/Problem", schemaRef(issue, "409"))
        assertEquals("#/components/schemas/Problem", schemaRef(issue, "422"))
        assertEquals("#/components/schemas/Problem", schemaRef(issue, "503"))
        assertTrue(description(issue, "422").contains("GRANT_NOT_APPROVED")) {
            "The 422 answer of issueWorkerIdentity must name GRANT_NOT_APPROVED. Set its description in openapi/grants.openapi.json."
        }
        assertTrue(description(issue, "409").contains("another suborg")) {
            "The 409 answer of issueWorkerIdentity must say that it covers a sandboxId that another suborg holds. Set its description in openapi/grants.openapi.json."
        }
        assertTrue(description(issue, "503").contains("Send the call again")) {
            "The 503 answer of issueWorkerIdentity must say that the caller can send the call again. Set its description in openapi/grants.openapi.json."
        }
        assertTrue(description(issue, "503").contains("APPROVALS_OUT_OF_DATE")) {
            "The 503 answer of issueWorkerIdentity must name APPROVALS_OUT_OF_DATE, for a repeat in a process with older approvals. Set its description in openapi/grants.openapi.json."
        }

        val read = operation(WORKER_IDENTITY_PATH, "get")
        assertEquals("readWorkerIdentity", read.text("operationId"))
        assertEquals(setOf("200", "401", "404", "503"), responseCodes(read)) {
            "The answers of readWorkerIdentity must hold 401 and 503 for the caller, and 404 for an unknown id or another suborg. Set them in openapi/grants.openapi.json."
        }
        assertEquals("#/components/schemas/WorkerIdentity", schemaRef(read, "200"))
        assertEquals("#/components/schemas/Problem", schemaRef(read, "401"))
        assertEquals("#/components/schemas/Problem", schemaRef(read, "404"))
        assertEquals("#/components/schemas/Problem", schemaRef(read, "503"))
        assertTrue(description(read, "503").contains("APPROVALS_OUT_OF_DATE")) {
            "The 503 answer of readWorkerIdentity must name APPROVALS_OUT_OF_DATE, for a read in a process with older approvals. Set its description in openapi/grants.openapi.json."
        }

        val revoke = operation(WORKER_IDENTITY_PATH, "delete")
        assertEquals("revokeWorkerIdentity", revoke.text("operationId"))
        assertEquals(setOf("204", "401", "403", "503"), responseCodes(revoke)) {
            "The answers of revokeWorkerIdentity must hold 401, 403 and 503 for the caller. Add them to openapi/grants.openapi.json."
        }
        assertEquals("#/components/schemas/Problem", schemaRef(revoke, "403"))
        assertTrue(description(revoke, "204").contains("unknown")) {
            "The 204 answer of revokeWorkerIdentity must say that a repeat and an unknown id also answer 204."
        }

        val problemCode = at("/components/schemas/Problem/properties/code")
        assertEquals("string", problemCode.text("type"))
        assertFalse(at("/components/schemas/Problem/required").strings().contains("code")) {
            "The Problem field code must be optional. Remove it from the required list of Problem."
        }
    }

    @Test
    fun `the worker identity body requires each field except role and limits each list to 20 names`() {
        val issue = operation("/api/v1/worker-identities", "post")
        assertEquals(
            "#/components/schemas/WorkerIdentityInput",
            issue.at("/requestBody/content/application~1json/schema/\$ref").asString(),
        )

        val body = at("/components/schemas/WorkerIdentityInput")
        val required = body.at("/required").strings().toSet()
        assertEquals(
            setOf("sandboxId", "suborg", "product", "lane", "idea", "requestedBy", "egress", "secrets", "expiresAt"),
            required,
        ) {
            "The required fields of WorkerIdentityInput must be every field except role."
        }

        assertTrue(body.at("/properties/expiresAt/description").asString().contains("24 hours")) {
            "The expiresAt field of WorkerIdentityInput must state that it is at most 24 hours ahead. Set its description in openapi/grants.openapi.json."
        }

        for (list in listOf("egress", "secrets")) {
            val names = body.at("/properties/$list")
            assertEquals("array", names.text("type"))
            assertEquals(20, names.at("/maxItems").asInt()) {
                "The $list list of WorkerIdentityInput must hold at most 20 names. Set maxItems to 20."
            }
            assertTrue(names.at("/uniqueItems").asBoolean()) {
                "The $list list of WorkerIdentityInput must hold unique names. Set uniqueItems to true."
            }
            assertEquals(NAME_PATTERN, names.at("/items/pattern").asString()) {
                "The $list names must match the name pattern $NAME_PATTERN."
            }
        }
    }

    @Test
    fun `each text field of the worker identity body names the text pattern and the 128 character bound`() {
        val text = at("/components/schemas/WorkerIdentityText")
        assertEquals(TEXT_PATTERN, text.text("pattern")) {
            "The WorkerIdentityText schema must hold the text pattern $TEXT_PATTERN."
        }
        assertEquals(128, text.at("/maxLength").asInt()) {
            "The WorkerIdentityText schema must hold a maxLength of 128."
        }

        for (field in listOf("sandboxId", "suborg", "product", "lane", "idea", "requestedBy", "role")) {
            assertEquals(
                "#/components/schemas/WorkerIdentityText",
                at("/components/schemas/WorkerIdentityInput/properties/$field/\$ref").asString(),
            ) {
                "The $field field of WorkerIdentityInput must refer to WorkerIdentityText."
            }
        }

        val answer = description(operation("/api/v1/worker-identities", "post"), "400")
        assertTrue(answer.contains("128 characters")) {
            "The 400 answer of issueWorkerIdentity must name the text field case. Set its description in openapi/grants.openapi.json."
        }
        assertTrue(answer.contains("not after now")) {
            "The 400 answer of issueWorkerIdentity must name the past expiry case. Set its description in openapi/grants.openapi.json."
        }
    }

    @Test
    fun `the file lists the sandbox lookup with its sandboxId parameter, its six answer fields and the answers of a reader`() {
        val lookup = operation("/api/v1/worker-identities", "get")
        assertEquals("readWorkerIdentityBySandbox", lookup.text("operationId"))
        assertEquals(setOf("200", "400", "401", "403", "404", "503"), responseCodes(lookup)) {
            "The answers of readWorkerIdentityBySandbox must hold 200, 400, 401, 403, 404 and 503. Add them to openapi/grants.openapi.json."
        }
        assertEquals("#/components/schemas/WorkerIdentityLookup", schemaRef(lookup, "200"))
        assertEquals("#/components/schemas/Problem", schemaRef(lookup, "403"))
        assertTrue(description(lookup, "403").contains("READER_NOT_LISTED")) {
            "The 403 answer of readWorkerIdentityBySandbox must name READER_NOT_LISTED. Set its description in openapi/grants.openapi.json."
        }
        assertTrue(description(lookup, "403").contains("grants.worker-identity.sandbox-reading-clients")) {
            "The 403 answer of readWorkerIdentityBySandbox must name the reading list. Set its description in openapi/grants.openapi.json."
        }

        val parameter = lookup.at("/parameters/0")
        assertEquals("sandboxId", parameter.text("name"))
        assertEquals("query", parameter.text("in"))
        assertTrue(parameter.at("/required").asBoolean()) {
            "The sandboxId parameter of readWorkerIdentityBySandbox must be required."
        }

        val answer = at("/components/schemas/WorkerIdentityLookup")
        assertEquals(LOOKUP_FIELDS, answer.at("/required").strings().toSet()) {
            "The required fields of WorkerIdentityLookup must be the six fields of the answer."
        }
        assertEquals(LOOKUP_FIELDS, answer.at("/properties").propertyNames().toSet()) {
            "The properties of WorkerIdentityLookup must be exactly the six fields of the answer."
        }
        assertEquals("array", answer.at("/properties/secrets/type").asString())
        assertEquals(
            setOf("active", "revoked", "expired"),
            answer.at("/properties/state/enum").strings().toSet(),
        )
    }

    private fun JsonNode.text(field: String): String = at("/$field").asString()

    private fun JsonNode.strings(): List<String> = (0 until size()).map { get(it).asString() }

    private fun operation(path: String, method: String): JsonNode =
        at("/paths/${path.replace("/", "~1")}/$method")

    private fun at(pointer: String): JsonNode {
        val node = document.at(pointer)
        check(!node.isMissingNode) {
            "No node at $pointer in openapi/grants.openapi.json. Add it there, then run this test again."
        }
        return node
    }

    private fun responseCodes(operation: JsonNode): Set<String> =
        operation.at("/responses").propertyNames().toSet()

    private fun schemaRef(operation: JsonNode, code: String): String =
        operation.at("/responses/$code/content/application~1json/schema/\$ref").asString()
            .ifEmpty { operation.at("/responses/$code/content/application~1problem+json/schema/\$ref").asString() }

    private fun description(operation: JsonNode, code: String): String =
        operation.at("/responses/$code/description").asString()

    private companion object {
        const val WORKER_IDENTITY_PATH = "/api/v1/worker-identities/{workerIdentityId}"
        val LOOKUP_FIELDS = setOf("workerIdentityId", "sandboxId", "suborg", "state", "expiresAt", "secrets")
        const val NAME_PATTERN = "^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$"
        const val TEXT_PATTERN = "^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}\$"
    }
}
