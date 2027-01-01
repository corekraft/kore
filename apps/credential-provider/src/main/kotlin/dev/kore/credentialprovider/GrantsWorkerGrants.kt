package dev.kore.credentialprovider

import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.nio.file.Path
import java.time.Duration
import java.io.IOException
import java.time.Instant
import java.time.format.DateTimeParseException
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException

class GrantsFailure(message: String, fix: String, val retryable: Boolean = false) : PortFailure(message, fix, message)

internal fun grantsHttpClient(caFile: Path? = null): HttpClient {
    val builder = HttpClient.newBuilder()
        .followRedirects(HttpClient.Redirect.NEVER)
        .connectTimeout(Duration.ofSeconds(2))
        .proxy(HttpClient.Builder.NO_PROXY)
    if (caFile != null) builder.sslContext(grantsSslContext(caFile))
    return builder.build()
}

private fun grantsSslContext(caFile: Path): SSLContext {
    val trust = GrantsCaTrustManager(caFile)
    try {
        trust.acceptedIssuers
    } catch (failure: Exception) {
        throw IllegalStateException(
            "${GrantsSettings.CA_FILE} is \"$caFile\", which cannot be read as a PEM file of the CA that signs the certificates of Grants and of the realm: ${failure.message}. " +
                "Set ${GrantsSettings.CA_FILE} to a readable PEM file of the CA that signs the certificates of Grants and of the realm.",
            failure,
        )
    }
    return SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
}

class GrantsWorkerGrants(
    private val baseUrl: URI,
    private val bearerToken: (Deadline) -> String? = { null },
    private val limit: Duration = TIMEOUT,
    private val http: HttpClient = grantsHttpClient(),
    private val caFile: Path? = null,
    private val tokenRejectedFix: String? = null,
    private val invalidTokenFix: String? = null,
    private val invalidateToken: () -> Unit = {},
) : WorkerGrants {
    private val mapper = ObjectMapper()

    override fun findBySandbox(sandboxId: String, deadline: Deadline): WorkerIdentity? {
        val wait = Duration.ofMillis(minOf(limit.toMillis(), deadline.remainingMillis()))
        if (wait.isZero) {
            throw GrantsFailure(
                "the fetch reached its time limit before Grants was asked",
                "Retry the fetch. The whole fetch has a time limit of 3.5 seconds.",
            )
        }
        val query = "sandboxId=" + URLEncoder.encode(sandboxId, StandardCharsets.UTF_8)
        val request = HttpRequest.newBuilder(baseUrl.resolve("/api/v1/worker-identities?$query"))
            .header("Accept", "application/json")
        bearerToken(deadline)?.let { token ->
            try {
                request.header("Authorization", "Bearer $token")
            } catch (notAHeaderValue: IllegalArgumentException) {
                throw GrantsFailure(
                    "the token of this provider is not a valid header value",
                    invalidTokenFix ?: "Set ${GrantsSettings.TOKEN_FILE} to a file that holds one line of token characters, then retry the fetch.",
                )
            }
        }
        val afterToken = Duration.ofMillis(minOf(limit.toMillis(), deadline.remainingMillis()))
        if (afterToken.isZero) {
            throw GrantsFailure(
                "the fetch reached its time limit before Grants was asked",
                "Retry the fetch. The whole fetch has a time limit of 3.5 seconds.",
            )
        }
        val response = send(request.timeout(afterToken).GET().build(), afterToken)
        return when (response.statusCode()) {
            200 -> readIdentity(response.body())
            404 -> null
            401, 403 -> {
                invalidateToken()
                throw GrantsFailure(
                    "Grants refused the token of this provider with status ${response.statusCode()}",
                    tokenRejectedFix ?: "Set ${GrantsSettings.TOKEN_FILE} to a file that holds a token Grants accepts, then retry the fetch.",
                )
            }
            else -> throw GrantsFailure(
                "Grants answered status ${response.statusCode()} for a worker identity read",
                "Check that Grants answers at the address in ${GrantsSettings.URL}, then retry the fetch.",
            )
        }
    }

    private fun send(request: HttpRequest, limit: Duration): HttpResponse<String> {
        val exchange = http.sendAsync(request, HttpResponse.BodyHandlers.ofString())
        try {
            return exchange.get(limit.toMillis(), TimeUnit.MILLISECONDS)
        } catch (stalled: TimeoutException) {
            exchange.cancel(true)
            throw GrantsFailure(
                "Grants did not finish answering within ${limit.toMillis()} ms",
                "Check that Grants answers in time at the address in ${GrantsSettings.URL}, then retry the fetch.",
            )
        } catch (failed: ExecutionException) {
            val cause = failed.cause ?: failed
            if (caFile != null && isTlsFailure(cause)) throw tlsFailure(cause)
            if (cause !is IOException) throw cause
            throw GrantsFailure(
                "Grants could not be reached",
                "Check that Grants is up at the address in ${GrantsSettings.URL}, then retry the fetch.",
            )
        } catch (interrupted: InterruptedException) {
            exchange.cancel(true)
            Thread.currentThread().interrupt()
            throw GrantsFailure("the read of Grants was interrupted", "Retry the fetch.")
        }
    }

    private fun tlsFailure(cause: Throwable): GrantsFailure {
        val message = "The TLS connection to Grants was refused: ${cause.javaClass.simpleName}."
        val fix = "Check that the file in ${GrantsSettings.CA_FILE} holds the CA that signs the certificates of Grants and of the realm, " +
            "that the certificate names the host of ${GrantsSettings.URL}, and that it has not expired."
        return GrantsFailure(message, fix)
    }

    private fun readIdentity(body: String): WorkerIdentity {
        val node = try {
            mapper.readTree(body)
        } catch (malformed: JsonProcessingException) {
            throw unreadable("the answer is not JSON")
        }
        val state = stateOf(textField(node, "state"))
        return WorkerIdentity(
            workerIdentityId = textField(node, "workerIdentityId"),
            suborg = textField(node, "suborg"),
            secretNames = if (state == IdentityState.ACTIVE) secretNamesOf(node) else emptySet(),
            endsAt = instantField(node, "expiresAt"),
            state = state,
        )
    }

    private fun stateOf(word: String): IdentityState = when (word) {
        "active" -> IdentityState.ACTIVE
        "revoked" -> IdentityState.REVOKED
        "expired" -> IdentityState.EXPIRED
        else -> IdentityState.UNKNOWN
    }

    private fun textField(node: JsonNode, field: String): String {
        val value = node.get(field)
        if (value == null || !value.isTextual || value.asText().isBlank()) {
            throw unreadable("`$field` is missing or is not text")
        }
        return value.asText()
    }

    private fun instantField(node: JsonNode, field: String): Instant =
        try {
            Instant.parse(textField(node, field))
        } catch (malformed: DateTimeParseException) {
            throw unreadable("`$field` is not an ISO 8601 instant")
        }

    private fun secretNamesOf(node: JsonNode): Set<String> {
        val secrets = node.get("secrets")
        if (secrets == null || !secrets.isArray || secrets.any { !it.isTextual }) {
            throw unreadable("`secrets` is missing or is not a list of names")
        }
        return secrets.map { it.asText() }.toSet()
    }

    private fun unreadable(reason: String) = GrantsFailure(
        "Grants answered a worker identity that this provider cannot read: $reason",
        "Check that Grants answers a worker identity in the form this provider reads, then retry the fetch.",
    )

    private companion object {
        val TIMEOUT: Duration = Duration.ofMillis(3500)
    }
}

internal fun isTlsFailure(cause: Throwable?): Boolean {
    var current = cause
    while (current != null) {
        if (current is SSLException) return true
        current = current.cause
    }
    return false
}
