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
    fun `answers 200 with the existing request to a repeat of a source link, and 201 to a new one`() {
        assertThat(responsesOf("post /requests")).contains("200", "201")
    }

    @Test
    fun `answers 404 for an unknown request, and 409 for a move that is not allowed`() {
        assertThat(responsesOf("get /requests/{key}")).contains("404")
        assertThat(responsesOf("get /requests/{key}/timeline")).contains("404")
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
    fun `gives the spend call the record-spend scope, and answers 409 for an entry id with another body`() {
        assertThat(scopesOf("post /spend")).describedAs("scopes of post /spend").containsExactly("record-spend")
        assertThat(responsesOf("post /spend")).contains("400", "409")
        assertThat(dig("paths", "/spend", "post", "responses", "201", "description").toString())
            .contains("repeat with the same entryId and body returns the stored result")
        assertThat(dig("components", "responses", "EntryConflict", "description").toString())
            .contains("entry-conflict")
    }

    @Test
    fun `returns a list of timeline lines, each with its six fields, the eight events and the three results`() {
        val schema = dig("paths", "/requests/{key}/timeline", "get", "responses", "200", "content", "application/json", "schema")
            .asMap()
        assertThat(schema["type"]).isEqualTo("array")
        assertThat(schema["items"].asMap()["\$ref"]).isEqualTo("#/components/schemas/TimelineLine")
        assertThat(dig("components", "schemas", "TimelineLine", "required").asList())
            .containsExactlyInAnyOrderElementsOf(TIMELINE_FIELDS)
        assertThat(dig("components", "schemas", "TimelineLine", "properties").asMap().keys)
            .containsExactlyInAnyOrderElementsOf(TIMELINE_FIELDS)
        assertThat(dig("components", "schemas", "TimelineEvent", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(TIMELINE_EVENTS)
        assertThat(dig("components", "schemas", "TimelineResult", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(TIMELINE_RESULTS)
    }

    @Test
    fun `takes the spend fields, requires each one, and limits each one`() {
        assertRequired("post /spend", "RecordSpend", "request", "leaf", "kind", "amountCents", "currency", "source", "entryId")
        val properties = dig("components", "schemas", "RecordSpend", "properties").asMap()
        assertThat(properties.keys).containsExactlyInAnyOrderElementsOf(SPEND_FIELDS)
        assertThat(dig("components", "schemas", "SpendKind", "enum").asList())
            .containsExactlyInAnyOrder("sandbox", "grilling")
        assertThat(properties["amountCents"].asMap()["minimum"]).isEqualTo(0)
        assertThat(properties["source"].asMap()["maxLength"]).isEqualTo(100)
        assertThat(properties["entryId"].asMap()["maxLength"]).isEqualTo(64)
        val currency = Regex(properties["currency"].asMap()["pattern"].toString())
        assertThat(currency.matches("USD")).isTrue()
        assertThat(currency.matches("usd")).isFalse()
        assertThat(currency.matches("US")).isFalse()
    }

    @Test
    fun `gives the request record its eleven fields`() {
        assertThat(dig("components", "schemas", "Request", "properties").asMap().keys)
            .containsExactlyInAnyOrderElementsOf(RECORD_FIELDS)
    }

    @Test
    fun `gives the note at most 500 characters on the close call and on the request`() {
        assertThat(dig("components", "schemas", "Request", "properties", "note", "maxLength").toString()).isEqualTo("500")
        assertThat(dig("components", "schemas", "CloseRequest", "properties", "note", "maxLength").toString()).isEqualTo("500")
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
    fun `refuses a request key of 33 characters and accepts a request key of 32 characters`() {
        val schema = dig("components", "schemas", "RequestKey").asMap()
        val pattern = Regex(schema["pattern"].toString())
        val maxLength = schema["maxLength"] as? Int
            ?: error("RequestKey has no maxLength. Add maxLength: 32 to RequestKey in $CONTRACT_PATH.")
        fun passes(key: String): Boolean = pattern.matches(key) && key.length <= maxLength
        val thirtyTwo = "a".repeat(20) + "-" + "1".repeat(11)
        val thirtyThree = "a".repeat(20) + "-" + "1".repeat(12)
        assertThat(thirtyTwo).hasSize(32)
        assertThat(thirtyThree).hasSize(33)
        assertThat(passes(thirtyTwo)).describedAs("a key of 32 characters").isTrue()
        assertThat(passes(thirtyThree)).describedAs("a key of 33 characters").isFalse()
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
    fun `limits the title of a request to 1 to 200 characters`() {
        val title = dig("components", "schemas", "CreateRequest", "properties", "title").toString()
        assertThat(title).contains("minLength=1", "maxLength=200")
    }

    @Test
    fun `names the error codes request-not-found and state-move-invalid in the one error body`() {
        assertThat(dig("components", "schemas", "Error", "required").asList())
            .containsExactlyInAnyOrder("code", "message", "next")
        assertThat(dig("components", "schemas", "Error", "properties", "code", "enum").asList())
            .containsExactlyInAnyOrderElementsOf(ERROR_CODES)
    }

    @Test
    fun `answers the numbers of a product with the spend, the requests, the currencies and the idea-to-live`() {
        assertThat(responseSchemaRef("get /products/{product}/numbers", "200"))
            .isEqualTo("#/components/schemas/ProductNumbers")
        assertThat(dig("components", "schemas", "ProductNumbers", "required").asList())
            .containsExactlyInAnyOrderElementsOf(NUMBERS_FIELDS)
        assertThat(dig("components", "schemas", "ProductNumbers", "properties").asMap().keys)
            .containsExactlyInAnyOrderElementsOf(NUMBERS_FIELDS)
    }

    @Test
    fun `gives the spend in whole cents and the currency in capital letters, each one null when there is no single currency`() {
        val properties = dig("components", "schemas", "ProductNumbers", "properties").asMap()
        assertThat(properties["spendCents"].asMap()["type"]).isEqualTo(listOf("integer", "null"))
        assertThat(properties["spendCents"].asMap()["minimum"]).isEqualTo(0)
        assertThat(properties["currency"].asMap()["type"]).isEqualTo(listOf("string", "null"))
        val currency = Regex(properties["currency"].asMap()["pattern"].toString())
        assertThat(currency.matches("USD")).isTrue()
        assertThat(currency.matches("usd")).isFalse()
        assertThat(currency.matches("US")).isFalse()
    }

    @Test
    fun `gives each request of the numbers its key, its title and its spend in whole cents`() {
        val byRequest = dig("components", "schemas", "ProductNumbers", "properties", "byRequest").asMap()
        assertThat(byRequest["type"]).isEqualTo("array")
        assertThat(byRequest["items"].asMap()["\$ref"]).isEqualTo("#/components/schemas/RequestSpend")
        assertThat(dig("components", "schemas", "RequestSpend", "required").asList())
            .containsExactlyInAnyOrder("key", "title", "spendCents")
        assertThat(dig("components", "schemas", "RequestSpend", "properties", "key", "\$ref").toString())
            .isEqualTo("#/components/schemas/RequestKey")
        assertThat(dig("components", "schemas", "RequestSpend", "properties", "spendCents", "type").toString())
            .isEqualTo("integer")
    }

    @Test
    fun `maps each currency code of three capital letters to its whole cents`() {
        val currencies = dig("components", "schemas", "ProductNumbers", "properties", "currencies").asMap()
        assertThat(currencies["type"]).isEqualTo("object")
        assertThat(currencies["additionalProperties"].asMap()["type"]).isEqualTo("integer")
        assertThat(currencies["additionalProperties"].asMap()["minimum"]).isEqualTo(0)
        val code = Regex(currencies["propertyNames"].asMap()["pattern"].toString())
        assertThat(code.matches("USD")).isTrue()
        assertThat(code.matches("usd")).isFalse()
    }

    @Test
    fun `gives the idea-to-live as null, or as the total minutes, the minutes of each working state and the count`() {
        val ideaToLive = dig("components", "schemas", "ProductNumbers", "properties", "ideaToLive").asMap()
        assertThat(ideaToLive["anyOf"].asList())
            .containsExactly(mapOf("\$ref" to "#/components/schemas/IdeaToLive"), mapOf("type" to "null"))
        assertThat(dig("components", "schemas", "IdeaToLive", "required").asList())
            .containsExactlyInAnyOrder("totalMinutes", "byState", "count")
        assertThat(dig("components", "schemas", "IdeaToLive", "properties", "totalMinutes", "type").toString())
            .isEqualTo("integer")
        assertThat(dig("components", "schemas", "IdeaToLive", "properties", "count", "type").toString())
            .isEqualTo("integer")
        assertWholeMinutesForEachWorkingState(
            dig("components", "schemas", "IdeaToLive", "properties", "byState").asMap(),
            "the byState of IdeaToLive",
        )
    }

    @Test
    fun `answers the normal age of a product with a whole number of minutes for each working state`() {
        assertThat(responseSchemaRef("get /products/{product}/normal-age", "200"))
            .isEqualTo("#/components/schemas/NormalAge")
        assertWholeMinutesForEachWorkingState(dig("components", "schemas", "NormalAge").asMap(), "NormalAge")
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

    private fun responseSchemaRef(call: String, status: String): String =
        operationFor(call).body["responses"].asMap()[status].asMap()["content"].asMap()["application/json"]
            .asMap()["schema"].asMap()["\$ref"].toString()

    private fun assertWholeMinutesForEachWorkingState(schema: Map<String, Any?>, where: String) {
        assertThat(schema["required"].asList())
            .describedAs("required states of $where")
            .containsExactlyInAnyOrderElementsOf(WORKING_STATES)
        assertThat(schema["properties"].asMap().keys)
            .describedAs("states of $where")
            .containsExactlyInAnyOrderElementsOf(WORKING_STATES)
        WORKING_STATES.forEach { state ->
            assertThat(schema["properties"].asMap()[state].asMap()["type"])
                .describedAs("type of $state in $where")
                .isEqualTo("integer")
        }
    }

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
            "get /requests/{key}/timeline",
            "post /spend",
            "get /products/{product}/numbers",
            "get /products/{product}/normal-age",
        )
        val MOVES = listOf("post /requests/{key}/grilling", "post /requests/{key}/specced", "post /requests/{key}/close")
        val WRITE_CALLS = listOf(
            "post /requests", "post /requests/{key}/grilling",
            "post /requests/{key}/specced", "post /requests/{key}/close",
        )
        val READ_CALLS = listOf(
            "get /requests", "get /requests/{key}", "get /requests/{key}/timeline",
            "get /products/{product}/numbers", "get /products/{product}/normal-age",
        )
        val WORKING_STATES = listOf("received", "grilling", "specced", "delivering")
        val NUMBERS_FIELDS = listOf("spendCents", "currency", "byRequest", "currencies", "ideaToLive")
        val RECORD_FIELDS = listOf(
            "key", "title", "product", "sourceLink", "state", "stopTheLine",
            "steer", "endReason", "briefLink", "specIssue", "note",
        )
        val STATES = listOf("received", "grilling", "specced", "delivering", "live", "closed")
        val END_REASONS = listOf("duplicate", "does-not-fit", "vetoed", "superseded")
        val ERROR_CODES = listOf(
            "unauthorized", "forbidden", "bad-request", "request-not-found", "state-move-invalid", "entry-conflict",
        )
        val TIMELINE_FIELDS = listOf("at", "rule", "event", "before", "after", "result")
        val TIMELINE_EVENTS = listOf(
            "ci-finished", "pull-request-merged", "sandbox-gone", "claim-given-back",
            "state-too-old", "digest-reply", "slot-free", "daily-digest-time",
        )
        val TIMELINE_RESULTS = listOf("fired", "refused", "dry-run")
        val SPEND_FIELDS = listOf("request", "leaf", "kind", "amountCents", "currency", "source", "entryId")

        fun loadContract(): Map<String, Any?> {
            val file = File(CONTRACT_PATH)
            check(file.isFile) { "No contract at ${file.absolutePath}. Write the OpenAPI file at $CONTRACT_PATH." }
            @Suppress("UNCHECKED_CAST")
            return Yaml().load<Any?>(file.readText()) as Map<String, Any?>
        }
    }
}
