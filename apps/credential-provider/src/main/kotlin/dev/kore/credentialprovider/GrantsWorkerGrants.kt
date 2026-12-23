package dev.kore.credentialprovider

import com.fasterxml.jackson.databind.ObjectMapper
import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.time.Duration
import java.time.Instant

class GrantsFailure(message: String, fix: String) : PortFailure(message, fix)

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
        val response = send(request.GET().build())
        return when (response.statusCode()) {
            200 -> readIdentity(response.body())
            404 -> null
            401, 403 -> throw GrantsFailure(
                "Grants refused the token of this provider with status ${response.statusCode()}",
                "Set ${GrantsSettings.TOKEN_FILE} to a file that holds a token Grants accepts, then retry the fetch.",
            )
            else -> throw GrantsFailure(
                "Grants answered status ${response.statusCode()} for a worker identity read",
                "Check that Grants answers at the address in ${GrantsSettings.URL}, then retry the fetch.",
            )
        }
    }

    private fun send(request: HttpRequest): HttpResponse<String> =
        try {
            http.send(request, HttpResponse.BodyHandlers.ofString())
        } catch (unreachable: IOException) {
            throw GrantsFailure(
                "Grants could not be reached",
                "Check that Grants is up at the address in ${GrantsSettings.URL}, then retry the fetch.",
            )
        } catch (interrupted: InterruptedException) {
            Thread.currentThread().interrupt()
            throw GrantsFailure("the read of Grants was interrupted", "Retry the fetch.")
        }

    private fun readIdentity(body: String): WorkerIdentity =
        try {
            identityOf(body)
        } catch (malformed: Exception) {
            throw GrantsFailure(
                "Grants answered a worker identity that this provider cannot read",
                "Check that Grants answers a worker identity in the form this provider reads, then retry the fetch.",
            )
        }

    private fun identityOf(body: String): WorkerIdentity {
        val node = mapper.readTree(body)
        val active = node.path("state").asText() == "active"
        return WorkerIdentity(
            workerIdentityId = node.path("workerIdentityId").asText(),
            suborg = node.path("suborg").asText(),
            secretNames = if (active) node.path("secrets").map { it.asText() }.toSet() else emptySet(),
            endsAt = Instant.parse(node.path("expiresAt").asText()),
            revoked = !active,
        )
    }

    private companion object {
        val TIMEOUT: Duration = Duration.ofMillis(3500)
    }
}
