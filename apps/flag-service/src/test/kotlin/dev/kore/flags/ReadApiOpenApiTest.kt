package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.web.bind.annotation.RequestMethod
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping
import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.ObjectNode
import java.io.File

class ReadApiOpenApiTest : ApiTest() {
    private val openApi: JsonNode by lazy {
        val file = File("openapi/read-api.openapi.json")
        check(file.exists()) { "No OpenAPI file at ${file.absolutePath}. Write it at apps/flag-service/openapi/read-api.openapi.json." }
        mapper.readTree(file)
    }

    private val readRoles = listOf("platform-agent", "lane-agent", "operator", "reader")
    private val flagPath = "/api/v1/apps/{app}/flags/{flag}"
    private val listPath = "/api/v1/apps/{app}/flags"
    private val historyPath = "/api/v1/apps/{app}/flags/{flag}/history"

    @Test
    fun `the OpenAPI file is a document of OpenAPI version three point one`() {
        assertEquals("3.1.0", openApi.path("openapi").stringValue(""), "The field openapi must be 3.1.0.")
    }

    @Test
    fun `the OpenAPI file lists the three read calls and no other`() {
        val operations = openApi.path("paths").properties().associate { (path, item) -> path to item.fieldNames() }
        assertEquals(
            mapOf(flagPath to listOf("get"), listPath to listOf("get"), historyPath to listOf("get")),
            operations,
            "The OpenAPI file must list the three read calls as GET and no other path or method.",
        )
    }

    @Test
    fun `the OpenAPI file lists the roles platform-agent, lane-agent, operator and reader on each read call`() {
        listOf(flagPath, listPath, historyPath).forEach { path ->
            val roles = buildList { operation(path).path("x-allowed-roles").forEach { add(it.stringValue("")) } }
            assertEquals(readRoles, roles, "GET $path must list the roles $readRoles under x-allowed-roles.")
        }
    }

    @Test
    fun `each read call refuses with the shared Refusal schema on 401 and 403`() {
        listOf(flagPath, listPath, historyPath).forEach { path ->
            listOf("401", "403").forEach { status ->
                assertEquals(
                    "#/components/schemas/Refusal",
                    responseSchema(path, status).path("\$ref").stringValue(""),
                    "GET $path must answer $status with the shared Refusal schema.",
                )
            }
        }
    }

    @Test
    fun `each read call answers 503 with KEY_SET_UNREACHABLE and retry true, in the shared Refusal schema`() {
        listOf(flagPath, listPath, historyPath).forEach { path ->
            assertEquals(
                "#/components/schemas/Refusal",
                responseSchema(path, "503").path("\$ref").stringValue(""),
                "GET $path must answer 503 with the shared Refusal schema.",
            )
            val values = operation(path).path("responses").path("503").path("content").path("application/json")
                .path("examples").properties().map { (_, example) -> example.path("value") }
            assertEquals(
                listOf("KEY_SET_UNREACHABLE"),
                values.map { it.path("code").stringValue("") },
                "GET $path must name KEY_SET_UNREACHABLE in its 503 example.",
            )
            assertEquals(
                listOf(true),
                values.map { it.path("retry").booleanValue() },
                "GET $path must set retry to true in its 503 example.",
            )
        }
    }

    @Test
    fun `the read call and the history call refuse an unknown flag with FLAG_NOT_FOUND and status 404`() {
        listOf(flagPath, historyPath).forEach { path ->
            val response = operation(path).path("responses").path("404")
            assertEquals(
                "#/components/schemas/Refusal",
                responseSchema(path, "404").path("\$ref").stringValue(""),
                "GET $path must answer 404 with the shared Refusal schema.",
            )
            val codes = response.path("content").path("application/json").path("examples").properties()
                .map { (_, example) -> example.path("value").path("code").stringValue("") }
            assertEquals(listOf("FLAG_NOT_FOUND"), codes, "GET $path must name FLAG_NOT_FOUND in its 404 example.")
        }
    }

    @Test
    fun `the list call has no 404 answer`() {
        assertTrue(operation(listPath).path("responses").path("404").isMissingNode, "GET $listPath must not answer 404.")
    }

    @Test
    fun `the read call answers a flag in the shape of the read contract file`() {
        assertFits("read-staged-flag.json", flagPath)
    }

    @Test
    fun `the list call answers the flags in the shape of the list contract file`() {
        assertFits("list-flags.json", listPath)
    }

    @Test
    fun `the history call answers each change in the shape of the history contract file`() {
        assertFits("history-staged-flag.json", historyPath)
    }

    @Test
    fun `the fit check names a key that the schema does not list`() {
        val answer = (fixtureAnswer("read-staged-flag.json") as ObjectNode).put("surprise", "value")
        val found = problems(openApi, response200(flagPath), answer, "The answer in read-staged-flag.json")
        assertTrue(found.any { it.contains("\"surprise\"") }, "The fit check must name the key surprise, but found $found.")
    }

    @Test
    fun `each path of the OpenAPI file is a GET route of the flag service`() {
        val mapping = context.getBean("requestMappingHandlerMapping", RequestMappingHandlerMapping::class.java)
        val getPatterns = mapping.handlerMethods.keys
            .filter { RequestMethod.GET in it.methodsCondition.methods }
            .flatMap { it.patternValues }
            .toSet()
        openApi.path("paths").fieldNames().forEach { path ->
            assertTrue(
                path in getPatterns,
                "The OpenAPI path $path is no GET route of FlagsController. Add the route to FlagsController.kt or remove the path from read-api.openapi.json.",
            )
        }
    }

    private fun assertFits(fixture: String, path: String) {
        val found = problems(openApi, response200(path), fixtureAnswer(fixture), "The answer in $fixture")
        assertEquals(emptyList<String>(), found, "The file $fixture does not fit the 200 schema of GET $path.")
    }

    private fun fixtureAnswer(name: String): JsonNode {
        val stream = javaClass.getResourceAsStream("/contract/$name")
            ?: error("No contract file $name. Add it under apps/flag-service/src/test/resources/contract.")
        return stream.use { mapper.readTree(it) }
    }

    private fun operation(path: String, method: String = "get"): JsonNode {
        val node = openApi.path("paths").path(path).path(method)
        check(!node.isMissingNode) { "The OpenAPI file has no $method operation for $path. Add it under paths." }
        return node
    }

    private fun responseSchema(path: String, status: String): JsonNode {
        val node = operation(path).path("responses").path(status).path("content").path("application/json").path("schema")
        check(!node.isMissingNode) { "The OpenAPI file has no schema for status $status of GET $path." }
        return node
    }

    private fun response200(path: String): JsonNode = responseSchema(path, "200")

    private fun problems(root: JsonNode, schemaNode: JsonNode, answer: JsonNode, where: String): List<String> {
        val schema = resolve(root, schemaNode)
        val types = typesOf(schema)
        if (types.isNotEmpty() && types.none { isOfType(answer, it) }) {
            return listOf("$where is $answer, but the schema says ${types.joinToString(" or ")}.")
        }
        if (answer.isNull) return emptyList()
        val found = mutableListOf<String>()
        val properties = schema.path("properties")
        if (!properties.isMissingNode) {
            val listed = properties.fieldNames()
            val keys = answer.fieldNames()
            keys.filter { it !in listed }.forEach { found += "$where has the key \"$it\" that the schema does not list." }
            listed.filter { it !in keys }.forEach { found += "$where has no key \"$it\" that the schema lists." }
            listed.filter { it in keys }.forEach { name ->
                found += problems(root, properties.path(name), answer.path(name), "$where.$name")
            }
        }
        val items = schema.path("items")
        if (!items.isMissingNode && answer.isArray) {
            answer.forEachIndexed { index, item -> found += problems(root, items, item, "$where[$index]") }
        }
        return found
    }

    private fun resolve(root: JsonNode, node: JsonNode): JsonNode {
        val ref = node.path("\$ref")
        if (ref.isMissingNode) return node
        val target = ref.stringValue("").removePrefix("#/").split("/").fold(root) { at, token -> at.path(token) }
        check(!target.isMissingNode) { "The reference ${ref.stringValue("")} names no schema. Check components in read-api.openapi.json." }
        return target
    }

    private fun typesOf(schema: JsonNode): List<String> {
        val type = schema.path("type")
        return when {
            type.isMissingNode -> emptyList()
            type.isArray -> buildList { type.forEach { add(it.stringValue("")) } }
            else -> listOf(type.stringValue(""))
        }
    }

    private fun isOfType(node: JsonNode, type: String): Boolean = when (type) {
        "object" -> node.isObject
        "array" -> node.isArray
        "string" -> node.isString
        "integer" -> node.isIntegralNumber
        "boolean" -> node.isBoolean
        "null" -> node.isNull
        else -> false
    }

    private fun JsonNode.fieldNames(): List<String> = if (this is ObjectNode) properties().map { it.key } else emptyList()

    private fun JsonNode.properties(): List<Pair<String, JsonNode>> =
        if (this is ObjectNode) properties().map { it.key to it.value } else emptyList()
}
