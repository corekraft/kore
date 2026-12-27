package dev.kore.lanes.requests

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, RequestsFlagOnSeam::class)
class ShowQueueStepTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val writeToken = listOf("requests", "write").joinToString("-")
    private val readToken = listOf("requests", "read").joinToString("-")
    private val sourceLink = "https://github.com/corekraft/kore/issues/9304"
    private val product = "agent-runtime"

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(writeToken, setOf("write-request-state"))
        authorizer.grant(readToken, setOf("read"))
    }

    @Test
    fun `posts a request and gets it from the queue, then writes the output file if the variable is set`() {
        val body = createBody(title = "An idea", product = product, sourceLink = sourceLink)
        val postResponse = call("POST", "/requests", writeToken, body)
        assertThat(postResponse.statusCode()).isEqualTo(201)

        val listResponse = call("GET", "/requests?product=$product", readToken, null)
        assertThat(listResponse.statusCode()).isEqualTo(200)

        val rows = parseJsonArray(listResponse.body())
        assertThat(rows).hasSize(1)

        val row = rows[0]
        assertThat(row).containsKey("sourceLink")
        assertThat(row["sourceLink"]).isEqualTo(sourceLink)

        val outputPath = System.getenv("LANES_SHOW_OUT")
        if (outputPath != null) {
            val outputFile = Paths.get(outputPath)
            outputFile.parent?.let { Files.createDirectories(it) }

            val output = mapOf(
                "step" to "queue",
                "verdict" to "STAND-IN",
                "request" to row,
                "notes" to listOf(
                    "STAND-IN: the token and the flag are made up for this test run, and the rows live in memory.",
                    "next work by API does not exist yet, ticket 7484"
                )
            )

            val jsonOutput = mapToJson(output)
            Files.writeString(outputFile, jsonOutput)
        }
    }

    private fun createBody(title: String, product: String, sourceLink: String) =
        """{"title":"$title","product":"$product","sourceLink":"$sourceLink"}"""

    private fun call(method: String, path: String, token: String?, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }

    private fun parseJsonArray(json: String): List<Map<String, Any?>> {
        val trimmed = json.trim()
        if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) {
            throw IllegalArgumentException("Not a JSON array: $json")
        }

        val content = trimmed.substring(1, trimmed.length - 1).trim()
        if (content.isEmpty()) return emptyList()

        return content.split("},").mapIndexed { index, element ->
            val obj = element.trim() + (if (index < content.split("},").size - 1) "}" else "")
            parseJsonObject(obj)
        }
    }

    private fun parseJsonObject(json: String): Map<String, Any?> {
        val result = mutableMapOf<String, Any?>()
        var current = json.trim()
        if (current.startsWith("{")) current = current.substring(1)
        if (current.endsWith("}")) current = current.substring(0, current.length - 1)

        var i = 0
        while (i < current.length) {
            val quoteIndex = current.indexOf("\"", i)
            if (quoteIndex == -1) break

            val keyEnd = current.indexOf("\"", quoteIndex + 1)
            if (keyEnd == -1) break

            val key = current.substring(quoteIndex + 1, keyEnd)
            val colonIndex = current.indexOf(":", keyEnd)
            if (colonIndex == -1) break

            var valueStart = colonIndex + 1
            while (valueStart < current.length && current[valueStart].isWhitespace()) valueStart++

            val (value, nextIndex) = extractJsonValue(current, valueStart)
            result[key] = value
            i = nextIndex
        }

        return result
    }

    private fun extractJsonValue(json: String, startIndex: Int): Pair<Any?, Int> {
        var index = startIndex
        while (index < json.length && json[index].isWhitespace()) index++

        return when {
            json[index] == '"' -> {
                val endQuote = json.indexOf("\"", index + 1)
                val value = json.substring(index + 1, endQuote)
                Pair(value as Any?, endQuote + 1)
            }
            json[index] == '{' -> {
                var depth = 1
                var i = index + 1
                while (i < json.length && depth > 0) {
                    if (json[i] == '{') depth++
                    if (json[i] == '}') depth--
                    i++
                }
                val objStr = json.substring(index, i)
                Pair(parseJsonObject(objStr) as Any?, i)
            }
            json[index] == '[' -> {
                var depth = 1
                var i = index + 1
                while (i < json.length && depth > 0) {
                    if (json[i] == '[') depth++
                    if (json[i] == ']') depth--
                    i++
                }
                val arrStr = json.substring(index, i)
                Pair(parseJsonArray(arrStr) as Any?, i)
            }
            json[index] == 't' && json.substring(index, minOf(index + 4, json.length)) == "true" -> {
                Pair(true as Any?, index + 4)
            }
            json[index] == 'f' && json.substring(index, minOf(index + 5, json.length)) == "false" -> {
                Pair(false as Any?, index + 5)
            }
            json[index] == 'n' && json.substring(index, minOf(index + 4, json.length)) == "null" -> {
                Pair(null as Any?, index + 4)
            }
            else -> {
                var end = index
                while (end < json.length && json[end] != ',' && json[end] != '}' && json[end] != ']') end++
                val numStr = json.substring(index, end).trim()
                val value: Any? = if (numStr.contains(".")) numStr.toDouble() else numStr.toLong()
                Pair(value, end)
            }
        }
    }

    private fun mapToJson(map: Any?): String = when (map) {
        is Map<*, *> -> {
            val entries = map.entries.joinToString(",") { (key, value) ->
                "\"$key\":${mapToJson(value)}"
            }
            "{$entries}"
        }
        is List<*> -> {
            val elements = map.joinToString(",") { mapToJson(it) }
            "[$elements]"
        }
        is String -> "\"$map\""
        is Boolean, is Number -> map.toString()
        null -> "null"
        else -> "\"$map\""
    }
}
