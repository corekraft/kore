package dev.kore.bff.contract

import dev.kore.bff.Application
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.HttpMethod
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import java.io.File
import java.nio.file.Files
import java.nio.file.Path

@SpringBootTest
class BffContractTest {
    @Autowired
    private lateinit var context: WebApplicationContext

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private lateinit var handlers: RequestMappingHandlerMapping

    private val mockMvc: MockMvc by lazy {
        MockMvcBuilders.webAppContextSetup(context).build()
    }

    private val contract: JsonNode by lazy {
        MAPPER.readTree(File(CONTRACT_FILE).readText())
    }

    @Test
    fun `the OpenAPI file describes exactly the api routes the BFF serves, by path and method`() {
        val served = handlers.handlerMethods
            .filter { (_, handler) -> handler.beanType.protectionDomain.codeSource.location == APPLICATION_LOCATION }
            .keys
            .flatMap { info ->
                val methods = info.methodsCondition.methods.map { it.name }
                val paths = info.pathPatternsCondition?.patternValues.orEmpty().filter { it.startsWith("/api/") }
                paths.flatMap { path -> methods.map { method -> "$method $path" } }
            }
            .toSet()

        val described = operations().map { "${it.method} ${it.path}" }.toSet()

        assertEquals(
            served,
            described,
            "The OpenAPI file in $CONTRACT_FILE must describe the /api routes the BFF serves, by path and method.",
        )
    }

    @Test
    fun `each documented operation answers a status and a content type its responses name`() {
        for (operation in operations()) {
            val response = mockMvc.perform(request(HttpMethod.valueOf(operation.method), operation.path))
                .andReturn()
                .response
            val status = response.status.toString()
            val documented = operation.spec.path("responses").path(status)

            assertTrue(
                !documented.isMissingNode,
                "${operation.label} answered $status, but $CONTRACT_FILE documents only " +
                    "${operation.documentedStatuses().joinToString()}. Document $status or change the route.",
            )
            val mediaTypes = documented.path("content").propertyNames()
            if (mediaTypes.isNotEmpty()) {
                val contentType = response.contentType.orEmpty()
                assertTrue(
                    mediaTypes.any { contentType.startsWith(it) },
                    "${operation.label} answered $status with content type '$contentType', " +
                        "but ${CONTRACT_FILE} names ${mediaTypes.joinToString()}.",
                )
            }
        }
    }

    @Test
    fun `each documented operation answers a body that matches the schema its response names`() {
        for (operation in operations()) {
            val response = mockMvc.perform(request(HttpMethod.valueOf(operation.method), operation.path))
                .andReturn()
                .response
            val status = response.status.toString()
            val schema = operation.spec.path("responses").path(status)
                .path("content").path("application/json").path("schema")
            if (schema.isMissingNode) continue

            val problems = violations(schema, MAPPER.readTree(response.contentAsString), "${operation.label} $status body")

            assertTrue(
                problems.isEmpty(),
                "The body does not match the schema in ${CONTRACT_FILE}: ${problems.joinToString("; ")}",
            )
        }
    }

    private data class Operation(val method: String, val path: String, val spec: JsonNode) {
        val label: String get() = "$method $path"

        fun documentedStatuses(): List<String> = spec.path("responses").propertyNames().toList()
    }

    private fun operations(): List<Operation> =
        contract.path("paths").properties().flatMap { (path, item) ->
            item.properties()
                .filter { (method, _) -> method in HTTP_METHODS }
                .map { (method, spec) -> Operation(method.uppercase(), path, spec) }
        }

    private fun violations(schema: JsonNode, value: JsonNode, at: String): List<String> {
        val type = schema.path("type").asString()
        if (type.isNotEmpty() && !typeMatches(type, value)) {
            return listOf("$at is not $type")
        }
        val problems = mutableListOf<String>()
        val properties = schema.path("properties")
        if (value.isObject) {
            for (name in schema.path("required")) {
                if (value.get(name.asString()) == null) {
                    problems += "$at has no '${name.asString()}'"
                }
            }
            for ((name, subSchema) in properties.properties()) {
                value.get(name)?.let { problems += violations(subSchema, it, "$at.$name") }
            }
            val extra = schema.path("additionalProperties")
            for ((name, child) in value.properties()) {
                if (properties.has(name)) continue
                if (extra.isBoolean && !extra.booleanValue()) {
                    problems += "$at has '$name', which the schema does not allow"
                } else if (extra.isObject) {
                    problems += violations(extra, child, "$at.$name")
                }
            }
        }
        if (value.isArray && schema.has("items")) {
            value.forEachIndexed { index, item -> problems += violations(schema.path("items"), item, "$at[$index]") }
        }
        return problems
    }

    private fun typeMatches(type: String, value: JsonNode): Boolean =
        when (type) {
            "object" -> value.isObject
            "array" -> value.isArray
            "boolean" -> value.isBoolean
            "string" -> value.isString
            "integer" -> value.isIntegralNumber
            "number" -> value.isNumber
            else -> error("The contract uses the type '$type', which this check does not know. Use object, array, boolean, string, integer or number.")
        }

    companion object {
        private const val CONTRACT_FILE = "openapi/bff.openapi.json"
        private val APPLICATION_LOCATION = Application::class.java.protectionDomain.codeSource.location
        private val MAPPER = ObjectMapper()
        private val HTTP_METHODS = setOf("get", "put", "post", "delete", "options", "head", "patch", "trace")
        private val directory: Path = Files.createTempDirectory("kore-bff-contract")

        @JvmStatic
        @DynamicPropertySource
        fun flagsDirectory(registry: DynamicPropertyRegistry) {
            Files.writeString(directory.resolve("flags.json"), "{\"golden-path-example-banner\": true}")
            registry.add("kore.flags.directory") { directory.toString() }
        }
    }
}
