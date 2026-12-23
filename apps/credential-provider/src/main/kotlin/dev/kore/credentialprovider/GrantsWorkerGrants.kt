package dev.kore.credentialprovider

import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.time.Duration
import java.time.Instant

class GrantsFailure(message: String) : RuntimeException(message)

class GrantsWorkerGrants(
    private val baseUrl: URI,
    private val bearerToken: () -> String? = { null },
    private val http: HttpClient = HttpClient.newBuilder()
        .followRedirects(HttpClient.Redirect.NEVER)
        .connectTimeout(Duration.ofSeconds(2))
        .build(),
) : WorkerGrants {
    private val mapper = ObjectMapper()

    override fun findBySandbox(sandboxId: String): WorkerIdentity? {
        val query = "sandboxId=" + URLEncoder.encode(sandboxId, StandardCharsets.UTF_8)
        val request = HttpRequest.newBuilder(baseUrl.resolve("/api/v1/worker-identities?$query"))
            .timeout(TIMEOUT)
            .header("Accept", "application/json")
        bearerToken()?.let { request.header("Authorization", "Bearer $it") }
        val response = http.send(request.GET().build(), HttpResponse.BodyHandlers.ofString())
        return when (response.statusCode()) {
            200 -> identityOf(response.body())
            404 -> null
            else -> throw GrantsFailure("Grants answered status ${response.statusCode()} for a worker identity read")
        }
    }

    private fun identityOf(body: String): WorkerIdentity {
        val node = mapper.readTree(body)
        val state = node.path("state").asText()
        if (state !in KNOWN_STATES) {
            throw GrantsFailure(
                "Grants answered the worker identity state \"$state\", which this provider does not know. " +
                    "Update the provider to read that state before it decides a fetch.",
            )
        }
        return WorkerIdentity(
            workerIdentityId = node.path("workerIdentityId").asText(),
            suborg = node.path("suborg").asText(),
            secretNames = node.path("secrets").map { it.asText() }.toSet(),
            endsAt = Instant.parse(node.path("expiresAt").asText()),
            revoked = state == "revoked",
        )
    }

    private companion object {
        val TIMEOUT: Duration = Duration.ofMillis(3500)
        val KNOWN_STATES = setOf("active", "revoked", "expired")
    }
}
