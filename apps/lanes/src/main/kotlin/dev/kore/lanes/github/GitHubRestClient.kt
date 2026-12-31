package dev.kore.lanes.github

import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpHeaders
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal class GitHubRestClient(
    private val baseUrl: String,
    private val repository: String,
    private val credential: String?,
    private val client: HttpClient,
    private val requestTimeout: Duration = Duration.ofSeconds(10),
) {
    fun get(path: String): JsonNode? {
        val response = send(path)
        return when (response.statusCode()) {
            404 -> null
            in 200..299 -> parse(path, response.body())
            else -> throw GitHubRequestFailed(fullPath(path), response.statusCode(), response.headers(), response.body())
        }
    }

    fun required(path: String): JsonNode = get(path) ?: throw GitHubRequestFailed(fullPath(path), 404)

    fun graphql(query: String, variables: Map<String, Any?> = emptyMap()): JsonNode {
        val bodyMap = mapOf("query" to query, "variables" to variables)
        val body = MAPPER.writeValueAsString(bodyMap)
        val request = HttpRequest.newBuilder(URI.create(baseUrl + "/graphql"))
        request.header("Accept", "application/vnd.github+json")
        request.header("X-GitHub-Api-Version", "2022-11-28")
        request.header("Content-Type", "application/json")
        if (credential != null) request.header("Authorization", "Bearer $credential")
        request.timeout(requestTimeout)
        request.POST(HttpRequest.BodyPublishers.ofString(body))
        return try {
            val response = client.send(request.build(), HttpResponse.BodyHandlers.ofString())
            when (response.statusCode()) {
                in 200..299 -> {
                    val result = parse("/graphql", response.body())
                    if (result.has("errors")) {
                        val errors = result.path("errors")
                        if (errors.isArray && errors.size() > 0) {
                            val firstError = errors[0]
                            val errorType = firstError.path("type").asText("unknown")
                            val errorMessage = firstError.path("message").asText(null)
                            val reason = buildGraphQLErrorReason(errorType, errorMessage)
                            throw GitHubRequestFailed("/graphql", null, reason = reason, method = "POST")
                        } else {
                            throw GitHubRequestFailed("/graphql", null, reason = "GraphQL error unknown. Compare the query with the GitHub schema and limits, then read again.", method = "POST")
                        }
                    }
                    result
                }
                else -> throw GitHubRequestFailed("/graphql", response.statusCode(), response.headers(), response.body(), method = "POST")
            }
        } catch (failure: IOException) {
            throw GitHubRequestFailed("/graphql", null, method = "POST")
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            throw GitHubRequestFailed("/graphql", null, method = "POST")
        }
    }

    private fun buildGraphQLErrorReason(errorType: String, errorMessage: String?): String {
        val condensedMessage = if (errorMessage != null) {
            val collapsed = errorMessage.replace(Regex("\\s+"), " ").trim()
            if (collapsed.length > 200) collapsed.take(200) else collapsed
        } else {
            null
        }

        val messagePart = if (condensedMessage != null) """ "$condensedMessage"""" else ""
        val fix = when (errorType) {
            "FORBIDDEN", "NOT_FOUND" -> "Check that the credential can read the repository, then read again."
            "RATE_LIMITED", "RATE_LIMIT" -> "GitHub limits the request rate. Wait, then read again."
            else -> "Compare the query with the GitHub schema and limits, then read again."
        }

        return "GraphQL error $errorType$messagePart. $fix"
    }

    private fun send(path: String): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create(baseUrl + fullPath(path)))
        request.header("Accept", "application/vnd.github+json")
        request.header("X-GitHub-Api-Version", "2022-11-28")
        if (credential != null) request.header("Authorization", "Bearer $credential")
        request.timeout(requestTimeout)
        request.GET()
        return try {
            client.send(request.build(), HttpResponse.BodyHandlers.ofString())
        } catch (failure: IOException) {
            throw GitHubRequestFailed(fullPath(path), null)
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            throw GitHubRequestFailed(fullPath(path), null)
        }
    }

    private fun parse(path: String, body: String): JsonNode =
        try {
            MAPPER.readTree(body)
        } catch (failure: JacksonException) {
            throw GitHubRequestFailed(fullPath(path), null)
        }

    private fun fullPath(path: String): String = "/repos/$repository/$path"

    private companion object {
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}

internal class GitHubRequestFailed(val path: String, val status: Int?, val headers: HttpHeaders? = null, val body: String? = null, val reason: String? = null, val method: String = "GET") :
    RuntimeException(
        when {
            reason != null -> "GitHub $method $path: $reason"
            status == null -> "GitHub did not answer $method $path. Check that the base address is reachable, then read again."
            else -> "GitHub answered status $status to $method $path. Read again later. A 401 or 403 means the credential lacks read access."
        }
    )
